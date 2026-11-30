import { TZDate } from "@date-fns/tz";
import {
  addDays,
  type ProgressApi,
  type ProgressSession,
  resolveTimeZone,
  todayIn,
} from "~/lib/progress";
import type { RoutineApi } from "~/lib/routines/api";
import type { RoutineOccurrence } from "~/lib/routines/occurrences";
import { dayLabel, rowFor, timeLabel } from "../activity/log";
import type { EarnedAward } from "../awards/AwardBadge";
import type { AwardEngine } from "../awards/engine";
import { MODES, PLACES } from "../session-setup/setup";
import type { ActivityEntry, Occurrence, RecentSession } from "./types";

/**
 * The dashboard's data (PRD 9.3), one small typed function per source. Every
 * number comes from the merged engines: finished sessions, the activity log
 * and the check-in graph through the progress API (TECH-STACK 8.2), upcoming
 * occurrences through the routines API (8), and unseen awards through the
 * award engine. The screen never counts anything itself.
 */

/** How many sessions Again offers. */
export const AGAIN_LIMIT = 4;
/** The dashboard's activity card shows the five newest entries. */
export const ACTIVITY_LIMIT = 5;
/** The check-in graph is twenty whole weeks ending in today's week. */
export const CHECK_IN_DAYS = 140;
/** How far ahead the seven-day strip can page. */
export const UPCOMING_WEEKS = 4;

const DAY_MS = 86_400_000;

export interface CheckInSummary {
  /** Completed sessions per day, oldest first, ending today. */
  checkIns: readonly number[];
  streak: number;
  doneToday: boolean;
}

export interface DashboardSnapshot {
  /** Today, as an ISO date in the user's recorded time zone. */
  today: string;
  recent: readonly RecentSession[];
  upcoming: readonly Occurrence[];
  activity: readonly ActivityEntry[];
  checkIns: CheckInSummary;
  /** Awards earned outside a session, celebrated on arrival (PRD 9.3). */
  awards: readonly EarnedAward[];
}

/** What the reads need from the app around them. */
export interface DashboardSources {
  progress: Pick<ProgressApi, "readSessions" | "readActivity" | "readCheckIns">;
  routines: Pick<RoutineApi, "upcoming">;
  awards: Pick<AwardEngine, "unseen">;
  /** The trusted clock's now, in milliseconds (TECH-STACK 8.1). */
  now: () => number;
  /** The user's recorded IANA zone (PRD 9.2). */
  timeZone: string;
  joinWindowMinutes: number;
}

/**
 * The last completed sessions, newest first, for Again (PRD 9.4). A goal done
 * several times is offered once, with its newest setup.
 */
export function recentSessions(sessions: readonly ProgressSession[]): RecentSession[] {
  const seen = new Set<string>();
  const recent: RecentSession[] = [];
  const completed = sessions
    .filter((session) => session.outcome === "completed" && session.goal?.trim())
    .sort((a, b) => b.endedAt - a.endedAt);
  for (const session of completed) {
    const goal = (session.goal ?? "").trim();
    const key = goal.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    recent.push({
      id: session.id,
      goal,
      where: session.place === "on-screen" ? "device" : "offline",
      minutes: session.durationMinutes,
      mode: session.mode ?? undefined,
    });
    if (recent.length === AGAIN_LIMIT) break;
  }
  return recent;
}

/** One routine occurrence as the dashboard's row shows it (PRD 9.11). */
export function occurrenceRow(
  occurrence: RoutineOccurrence,
  now: number,
  timeZone: string,
): Occurrence {
  const due = now >= occurrence.start && now < occurrence.joinUntil;
  const setup = [
    occurrence.mode ? MODES[occurrence.mode].label : undefined,
    PLACES[occurrence.where === "on-screen" ? "device" : "offline"].label,
  ]
    .filter(Boolean)
    .join(" · ");
  return {
    id: occurrence.id,
    name: occurrence.name,
    day: todayIn(occurrence.start, timeZone),
    start: timeLabel(occurrence.start, timeZone),
    end: timeLabel(occurrence.end, timeZone),
    setup,
    due,
    closesIn: due ? Math.max(1, Math.ceil((occurrence.joinUntil - now) / 60_000)) : undefined,
    source: occurrence,
  };
}

/**
 * Routine occurrences from now until the end of the strip's last week, in
 * order (PRD 9.11). Skipped, joined and closed ones are already left out.
 */
export async function readUpcoming(sources: DashboardSources): Promise<Occurrence[]> {
  const now = sources.now();
  const today = todayIn(now, sources.timeZone);
  const lastDay = addDays(today, UPCOMING_WEEKS * 7);
  const [year = 1970, month = 1, day = 1] = lastDay.split("-").map(Number);
  const to = new TZDate(year, month - 1, day, 0, 0, sources.timeZone).getTime();
  // An occurrence already in its join window started before `now`.
  const from = now - sources.joinWindowMinutes * 60_000;
  const occurrences = await sources.routines.upcoming({ from, to: Math.max(to, now + DAY_MS) });
  return occurrences.map((occurrence) => occurrenceRow(occurrence, now, sources.timeZone));
}

/** "16:42" today, "Yesterday", then "27 Nov". */
function whenLabel(at: number, today: string, timeZone: string): string {
  const day = todayIn(at, timeZone);
  if (day === today) return timeLabel(at, timeZone);
  const label = dayLabel(day, today);
  if (label === "Yesterday") return label;
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone }).format(at);
}

/** The activity log's newest entries, in the Activity page's own words (PRD 9.12). */
export async function readActivity(
  sources: DashboardSources,
  sessions: readonly ProgressSession[],
  today: string,
): Promise<ActivityEntry[]> {
  const page = await sources.progress.readActivity({ limit: ACTIVITY_LIMIT });
  const byId = new Map(sessions.map((session) => [session.id, session]));
  return page.items.map((item) => {
    const session = item.entry.sessionId ? byId.get(item.entry.sessionId) : undefined;
    const row = rowFor(item, session, sources.timeZone);
    return {
      id: row.id,
      kind: row.kind,
      tone: row.tone,
      awardId: row.awardId,
      title: row.title,
      detail: row.detail ?? undefined,
      when: whenLabel(row.at, today, sources.timeZone),
    };
  });
}

/**
 * The check-in graph and streak (PRD 9.13), from completed session records
 * only. The sessions are the ones Again already read.
 */
export async function readCheckIns(
  sources: DashboardSources,
  sessions: readonly ProgressSession[],
  today: string,
): Promise<CheckInSummary> {
  const summary = await sources.progress.readCheckIns({
    today,
    days: CHECK_IN_DAYS,
    sessions,
  });
  return {
    checkIns: summary.days.map((day) => day.count),
    streak: summary.streak,
    doneToday: summary.doneToday,
  };
}

/**
 * Everything the dashboard shows, loaded together for one account. Only the
 * activity rows and the check-ins need the sessions first; the routines and
 * the unseen awards are asked for at the same moment as the sessions, not
 * after them, so the slowest single read decides the wait, not their sum.
 */
export async function loadDashboard(
  uid: string,
  sources: DashboardSources,
): Promise<DashboardSnapshot> {
  const timeZone = resolveTimeZone(sources.timeZone);
  const zoned = { ...sources, timeZone };
  const today = todayIn(sources.now(), timeZone);
  // One read of the finished sessions serves Again, the graph and the
  // activity rows' goals.
  const reading = sources.progress.readSessions();
  const [sessions, upcoming, activity, checkIns, awards] = await Promise.all([
    reading,
    readUpcoming(zoned),
    reading.then((sessions) => readActivity(zoned, sessions, today)),
    reading.then((sessions) => readCheckIns(zoned, sessions, today)),
    sources.awards.unseen(uid),
  ]);
  return { today, recent: recentSessions(sessions), upcoming, activity, checkIns, awards };
}

export function emptySnapshot(today: string): DashboardSnapshot {
  return {
    today,
    recent: [],
    upcoming: [],
    activity: [],
    checkIns: { checkIns: [], streak: 0, doneToday: false },
    awards: [],
  };
}
