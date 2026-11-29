import {
  type ActivityItem,
  awardById,
  isoDay,
  type ProgressSession,
  TIER_LABEL,
} from "~/lib/progress";

export type Filter = "all" | "sessions" | "routines" | "awards";

export const FILTERS = [
  { id: "all", label: "All" },
  { id: "sessions", label: "Sessions" },
  { id: "routines", label: "Routines" },
  { id: "awards", label: "Awards" },
] as const satisfies readonly { id: Filter; label: string }[];

const SESSION_KINDS = new Set([
  "session-completed",
  "session-not-completed",
  "session-interrupted",
  "session-technical-issue",
  "session-extended",
]);

const ROUTINE_KINDS = new Set([
  "routine-missed",
  "routine-skipped",
  "routine-created",
  "routine-changed",
  "routine-deleted",
]);

/** Which filter a log entry belongs to. */
export function matches(entry: ActivityItem, filter: Filter) {
  if (filter === "all") return true;
  if (filter === "awards") return entry.kind === "award";
  if (filter === "sessions") return SESSION_KINDS.has(entry.kind);
  return ROUTINE_KINDS.has(entry.kind);
}

/** A session entry, or an extension of one, opens the session's record. */
export function isSessionEntry(entry: ActivityItem) {
  return SESSION_KINDS.has(entry.kind);
}

export function isRoutineEntry(entry: ActivityItem) {
  return ROUTINE_KINDS.has(entry.kind);
}

export const OUTCOME_LABEL = {
  completed: "Completed",
  "not-completed": "Not completed",
  interrupted: "Interrupted",
  "technical-issue": "Technical issue",
} as const;

/** Said of a completed session: who called it (PRD 9.12). */
export const BY_LABEL = {
  buddy: "Buddy saw you finish",
  user: "You confirmed it",
} as const;

/** Said of the neutral outcomes (PRD 9.13). */
export const NEUTRAL = "Doesn't count for or against you";

export const PLACE_LABEL = { "on-screen": "This device", offline: "Offline" } as const;
export const MODE_LABEL = {
  relaxed: "Relaxed",
  focused: "Focused",
  "locked-in": "Locked in",
} as const;
export const VERDICT_LABEL = {
  done: "Done",
  "not-done": "Not done",
  unclear: "Couldn't tell",
} as const;

/** The whole session in minutes: the chosen time plus every extension. */
export function totalMinutes(session: ProgressSession) {
  return session.extensionsMinutes.reduce((sum, minutes) => sum + minutes, session.durationMinutes);
}

/** "35 min", or "35 min: 25 planned, 10 more" with extensions. */
export function lengthLabel(session: ProgressSession) {
  const total = totalMinutes(session);
  if (session.extensionsMinutes.length === 0) return `${total} min`;
  return `${total} min: ${session.durationMinutes} planned, ${session.extensionsMinutes.join(" + ")} more`;
}

function quote(goal: string | undefined) {
  return goal?.trim() ? `“${goal.trim()}”` : "a session";
}

/** What the row opens: a session's record, an award, or nothing. */
export type RowOpens = "session" | "award" | null;

export interface ActivityRow {
  id: string;
  at: number;
  kind: ActivityItem["kind"];
  tone: ActivityItem["tone"];
  title: string;
  detail: string | null;
  time: string;
  /** The session's id when the row opens a record (or extends one). */
  sessionId?: string;
  /** The award's id when the row opens an award. */
  awardId?: string;
  opens: RowOpens;
}

const ROUTINE_VERB = {
  "routine-created": "Created",
  "routine-changed": "Changed",
  "routine-deleted": "Deleted",
} as const;

/**
 * One log row, in the approved words: session rows name the goal, award rows
 * say what changed, routine rows keep the routine's name. The progress
 * engine's generic title is the fallback when a record is incomplete.
 */
export function rowFor(
  entry: ActivityItem,
  session: ProgressSession | undefined,
  timeZone: string,
): ActivityRow {
  const base = {
    id: entry.id,
    at: entry.at,
    kind: entry.kind,
    tone: entry.tone,
    time: timeLabel(entry.at, timeZone),
  };
  const stored = entry.entry;
  switch (entry.kind) {
    case "session-completed":
    case "session-not-completed":
    case "session-interrupted":
    case "session-technical-issue": {
      const goal = quote(session?.goal);
      const title =
        entry.kind === "session-completed"
          ? `Completed ${goal}`
          : entry.kind === "session-not-completed"
            ? `Didn't finish ${goal}`
            : entry.kind === "session-interrupted"
              ? `Interrupted ${goal}`
              : `Technical issue in ${goal}`;
      const minutes = session ? totalMinutes(session) : stored.minutes;
      let detail: string | null = null;
      if (entry.kind === "session-completed") {
        const who = stored.completionSource === "buddy" ? BY_LABEL.buddy : BY_LABEL.user;
        detail = [minutes !== undefined ? `${minutes} min` : null, who].filter(Boolean).join(" · ");
      } else if (entry.kind === "session-not-completed") {
        detail = [minutes !== undefined ? `${minutes} min` : null, OUTCOME_LABEL["not-completed"]]
          .filter(Boolean)
          .join(" · ");
      } else if (entry.kind === "session-interrupted") {
        detail = NEUTRAL;
      } else {
        detail = stored.issue ?? entry.detail;
      }
      return {
        ...base,
        title,
        detail,
        sessionId: stored.sessionId,
        opens: stored.sessionId ? ("session" as const) : null,
      } satisfies ActivityRow;
    }
    case "session-extended":
      return {
        ...base,
        title: `Extended ${quote(session?.goal)}`,
        detail: `by ${stored.minutes ?? 0} min`,
        sessionId: stored.sessionId,
        opens: stored.sessionId ? ("session" as const) : null,
      } satisfies ActivityRow;
    case "routine-missed":
      return { ...base, title: entry.title, detail: null, opens: null } satisfies ActivityRow;
    case "routine-skipped":
      return { ...base, title: entry.title, detail: null, opens: null } satisfies ActivityRow;
    case "routine-created":
    case "routine-changed":
    case "routine-deleted": {
      const name = stored.routineName ?? "a routine";
      return {
        ...base,
        title: `${ROUTINE_VERB[entry.kind]} the routine ${name}`,
        detail: null,
        opens: null,
      } satisfies ActivityRow;
    }
    case "award": {
      const awardId = stored.awardId;
      const def = awardId ? awardById(awardId) : undefined;
      const name = def?.title ?? "an achievement";
      const tier = stored.tier ? TIER_LABEL[stored.tier] : null;
      const title =
        stored.change === "upgraded" && tier
          ? `${name} went up to ${tier.toLowerCase()}`
          : `Earned ${name}`;
      return {
        ...base,
        title,
        detail: tier,
        awardId,
        opens: awardId ? ("award" as const) : null,
      } satisfies ActivityRow;
    }
  }
}

const LONG = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});
const LONG_YEAR = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const SINCE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const CLOCK = new Map<string, Intl.DateTimeFormat>();

/** "16:42" in the recorded zone. */
export function timeLabel(at: number, timeZone: string) {
  let format = CLOCK.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone,
    });
    CLOCK.set(timeZone, format);
  }
  return format.format(at).replace("24:", "00:");
}

const DAY_MS = 86_400_000;

/** "Today", "Yesterday", then "Friday 27 November" (with the year once it differs). */
export function dayLabel(day: string, today: string) {
  const at = new Date(`${day}T00:00:00Z`);
  const now = new Date(`${today}T00:00:00Z`);
  const ago = Math.round((now.getTime() - at.getTime()) / DAY_MS);
  if (ago === 0) return "Today";
  if (ago === 1) return "Yesterday";
  const format = at.getUTCFullYear() === now.getUTCFullYear() ? LONG : LONG_YEAR;
  return format.format(at).replace(",", "");
}

/** "2 September 2026", for the end of the log. */
export function sinceLabel(day: string) {
  return SINCE.format(new Date(`${day}T00:00:00Z`));
}

export interface DayGroup {
  day: string;
  entries: ActivityRow[];
}

/** Newest-first rows cut into days in the recorded zone, in the order given. */
export function groupByDay(rows: readonly ActivityRow[], timeZone: string): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const item of rows) {
    const day = isoDay(item.at, timeZone);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.entries.push(item);
    else groups.push({ day, entries: [item] });
  }
  return groups;
}

/** Completed sessions on a day, from the check-in days that end today. */
export function checkInsOn(day: string, days: readonly { day: string; count: number }[]): number {
  return days.find((entry) => entry.day === day)?.count ?? 0;
}
