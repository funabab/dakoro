import { AWARDS, type AwardDefinition, awardById, tierForProgress } from "./catalog";
import { minutesOfDay, type ZoneLike } from "./dates";
import { countsForAwards, sessionLengthMinutes } from "./session";
import { completedWeekends, countCompletedDays, longestStreak, totalCheckInDays } from "./streak";
import type {
  AwardRecord,
  ProgressProfile,
  ProgressSession,
  RoutineFacts,
  StoredActivityEntry,
  Tier,
} from "./types";
import { tierRank } from "./types";

/**
 * Every achievement, worked out from the activity log and each session's
 * details (PRD 9.14, Appendix B). The rules of B.1 are applied here, once:
 *
 * - Only completed sessions count, and only at 10 minutes or more. Missed,
 *   skipped and unfinished sessions never count; interrupted and
 *   technical-issue sessions are neutral (they neither add nor break).
 * - Only off-task nudges count for Unbroken and Back on Track. Idle nudges
 *   don't, since idle often means reading.
 * - Buddy Noticed counts every "done" the judge returned, including after
 *   ending early. A user-confirmed completion never counts for it.
 * - Meet Buddy is the one exception: it ignores the completion and length
 *   rules, and is earned at the end of the first session whatever its outcome.
 * - A deleted routine stops counting for Routine Builder, but awards it
 *   helped earn are kept (they are stored, and this engine never writes down).
 * - Dates and times of day use trusted server time in the recorded zone.
 */

export interface AwardInput {
  sessions: readonly ProgressSession[];
  activity: readonly StoredActivityEntry[];
  routines: readonly RoutineFacts[];
  profile: ProgressProfile;
  /** `VITE_AWARD_MIN_SESSION_MINUTES`, 10 by default. */
  minSessionMinutes: number;
  /** The stored awards; only Badge Collector reads them, to never lose ground. */
  awards?: readonly AwardRecord[];
}

export interface AwardComputation {
  id: string;
  progress: number;
  tier: Tier | null;
  earned: boolean;
}

function computeSessions(input: AwardInput): Map<string, AwardComputation> {
  const { profile, minSessionMinutes } = input;
  const zone: ZoneLike =
    profile.zoneHistory && profile.zoneHistory.length > 0
      ? { zone: profile.timeZone, history: profile.zoneHistory }
      : profile.timeZone;
  const eligible = input.sessions.filter((session) => countsForAwards(session, minSessionMinutes));
  const counts = countCompletedDays(eligible, zone);
  const modes = new Set(
    eligible
      .filter((session) => session.place === "on-screen" && session.mode !== null)
      .map((session) => session.mode as string),
  );
  const totalMinutes = eligible.reduce((sum, session) => sum + sessionLengthMinutes(session), 0);
  const perDay = [...counts.values()];
  const longestDay = perDay.reduce((most, count) => Math.max(most, count), 0);
  const lengthAtLeast = (minutes: number) =>
    eligible.some((session) => sessionLengthMinutes(session) >= minutes);
  const completedRoutineSessions = eligible.filter(
    (session) => session.routineOccurrenceId !== null,
  ).length;

  return new Map<string, AwardComputation>([
    ["first-anchor", oneOff("first-anchor", eligible.length >= 1)],
    ["meet-buddy", oneOff("meet-buddy", profile.personalizedBuddy || input.sessions.length > 0)],
    [
      "game-plan",
      oneOff(
        "game-plan",
        eligible.some((session) => session.planGiven),
      ),
    ],
    [
      "screen-time",
      oneOff(
        "screen-time",
        eligible.some((session) => session.place === "on-screen"),
      ),
    ],
    [
      "off-the-grid",
      oneOff(
        "off-the-grid",
        eligible.some((session) => session.place === "offline"),
      ),
    ],
    [
      "creature-of-habit",
      oneOff(
        "creature-of-habit",
        input.routines.length > 0 ||
          input.activity.some((entry) => entry.kind === "routine-created"),
      ),
    ],
    ["safe-harbour", oneOff("safe-harbour", profile.signedInWithGoogle)],
    ["try-them-all", steps("try-them-all", modes.size)],
    ["anchored", counted("anchored", eligible.length)],
    ["deep-water", counted("deep-water", Math.floor(totalMinutes / 60))],
    [
      "buddy-noticed",
      counted(
        "buddy-noticed",
        eligible.filter(
          (session) => session.completionSource === "buddy" && session.verdict === "done",
        ).length,
      ),
    ],
    ["double-shift", counted("double-shift", longestDay)],
    ["on-a-roll", counted("on-a-roll", longestStreak(counts))],
    ["show-up", counted("show-up", totalCheckInDays(counts))],
    ["weekend-warrior", counted("weekend-warrior", completedWeekends(counts))],
    ["right-on-time", counted("right-on-time", completedRoutineSessions)],
    ["never-miss", counted("never-miss", longestRoutineRun(input.activity, minSessionMinutes))],
    ["routine-builder", counted("routine-builder", maxConcurrentRoutines(input.routines))],
    [
      "locked-in",
      counted("locked-in", eligible.filter((session) => session.mode === "locked-in").length),
    ],
    [
      "unbroken",
      counted(
        "unbroken",
        eligible.filter(
          (session) =>
            (session.mode === "focused" || session.mode === "locked-in") &&
            session.offTaskNudges === 0 &&
            sessionLengthMinutes(session) >= 25,
        ).length,
      ),
    ],
    [
      "back-on-track",
      counted("back-on-track", eligible.filter((session) => session.offTaskNudges > 0).length),
    ],
    [
      "second-wind",
      counted(
        "second-wind",
        eligible.filter((session) => session.extensionsMinutes.length > 0).length,
      ),
    ],
    [
      "hands-on",
      counted("hands-on", eligible.filter((session) => session.place === "offline").length),
    ],
    [
      "early-bird",
      oneOff(
        "early-bird",
        eligible.some((session) => minutesOfDay(session.startedAt, zone) < 7 * 60),
      ),
    ],
    [
      "night-owl",
      oneOff(
        "night-owl",
        eligible.some((session) => minutesOfDay(session.startedAt, zone) > 22 * 60),
      ),
    ],
    ["long-haul", oneOff("long-haul", lengthAtLeast(60))],
    ["marathon", oneOff("marathon", lengthAtLeast(120))],
  ]);
}

function oneOff(id: string, earned: boolean): AwardComputation {
  return { id, progress: earned ? 1 : 0, tier: null, earned };
}

function steps(id: string, progress: number): AwardComputation {
  const award = awardById(id);
  return {
    id,
    progress,
    tier: null,
    earned: award?.steps !== undefined && progress >= award.steps,
  };
}

function counted(id: string, progress: number): AwardComputation {
  const award = awardById(id);
  const tier = award ? tierForProgress(award, progress) : null;
  return { id, progress, tier, earned: tier !== null };
}

type RoutineEventStatus = "completed" | "missed" | "skipped" | "neutral";

interface RoutineEvent {
  routineId: string;
  occurrenceId: string;
  at: number;
  status: RoutineEventStatus;
}

const STATUS_PRIORITY: Record<RoutineEventStatus, number> = {
  completed: 3,
  missed: 2,
  skipped: 1,
  neutral: 0,
};

function sessionStatus(entry: StoredActivityEntry, minMinutes: number): RoutineEventStatus {
  switch (entry.kind) {
    case "session-completed":
      // B.1: a completed session counts only at the minimum length. A shorter
      // one is neutral, like an interrupted session, so it neither adds to nor
      // breaks a routine's run.
      return (entry.minutes ?? 0) >= minMinutes ? "completed" : "neutral";
    case "session-not-completed":
      // Only interrupted and technical-issue sessions are neutral (B.1). A
      // joined occurrence that ended without finishing breaks the run, the
      // same as a missed one; #15 never logs a joined occurrence as missed.
      return "missed";
    case "routine-missed":
      return "missed";
    case "routine-skipped":
      return "skipped";
    default:
      return "neutral";
  }
}

const OCCURRENCE_ID = /^(?<routineId>.+)_(?<start>\d+)$/;

/**
 * The routine and occurrence an entry belongs to. A joined session record
 * carries only `routineOccurrenceId`, built as `${routineId}_${start}` by the
 * routines module; deriving it here means a caller that omits `routineId`
 * cannot permanently leave the session out of Never Miss (the log is
 * append-only and the first write wins).
 */
function routineOf(
  entry: StoredActivityEntry,
): { routineId: string; occurrenceId: string; start: number | null } | null {
  const occurrenceId = entry.occurrenceId ?? entry.routineOccurrenceId;
  if (!occurrenceId) return null;
  const parsed = OCCURRENCE_ID.exec(occurrenceId);
  const routineId = entry.routineId ?? parsed?.groups?.routineId ?? null;
  if (!routineId) return null;
  const start = parsed?.groups?.start !== undefined ? Number(parsed.groups.start) : null;
  return {
    routineId,
    occurrenceId,
    start: start !== null && Number.isFinite(start) ? start : null,
  };
}

/**
 * One event per routine occurrence, from the log: a joined session's own
 * entry, or a missed/skipped occurrence's entry. Duplicate writes of the same
 * occurrence collapse, and the strongest status wins.
 */
export function routineEvents(
  activity: readonly StoredActivityEntry[],
  minMinutes: number,
): RoutineEvent[] {
  const events = new Map<string, RoutineEvent>();
  for (const entry of activity) {
    if (
      entry.kind !== "session-completed" &&
      entry.kind !== "session-not-completed" &&
      entry.kind !== "session-interrupted" &&
      entry.kind !== "session-technical-issue" &&
      entry.kind !== "routine-missed" &&
      entry.kind !== "routine-skipped"
    ) {
      continue;
    }
    const routine = routineOf(entry);
    if (!routine) continue;
    const event: RoutineEvent = {
      routineId: routine.routineId,
      occurrenceId: routine.occurrenceId,
      // The occurrence's own start sorts a joined session with the missed and
      // skipped entries even though the session entry is written at its save.
      at: routine.start ?? entry.occurrenceAt ?? entry.at,
      status: sessionStatus(entry, minMinutes),
    };
    const key = `${routine.routineId}\u0000${routine.occurrenceId}`;
    const previous = events.get(key);
    if (!previous || STATUS_PRIORITY[event.status] > STATUS_PRIORITY[previous.status]) {
      events.set(key, event);
    }
  }
  return [...events.values()];
}

/**
 * The longest run of a single routine's occurrences that were joined and
 * completed with no miss in between (PRD B.5). A skip neither adds nor
 * breaks; an interrupted or technical-issue session is neutral (B.1), and so
 * is a completed session under the 10-minute minimum.
 */
export function longestRoutineRun(
  activity: readonly StoredActivityEntry[],
  minMinutes: number,
): number {
  const byRoutine = new Map<string, RoutineEvent[]>();
  for (const event of routineEvents(activity, minMinutes)) {
    const list = byRoutine.get(event.routineId) ?? [];
    list.push(event);
    byRoutine.set(event.routineId, list);
  }
  let longest = 0;
  for (const events of byRoutine.values()) {
    events.sort((a, b) => a.at - b.at);
    let run = 0;
    for (const event of events) {
      if (event.status === "completed") {
        run += 1;
        longest = Math.max(longest, run);
      } else if (event.status === "missed") {
        run = 0;
      }
    }
  }
  return longest;
}

/**
 * Routines active at the same time, ever (PRD B.5). A deleted routine stops
 * counting from its delete time, but the peak it reached before stays.
 */
export function maxConcurrentRoutines(routines: readonly RoutineFacts[]): number {
  const events: { at: number; delta: number }[] = [];
  for (const routine of routines) {
    const created = routine.createdAt ?? 0;
    if (routine.deletedAt !== null && routine.deletedAt < created) continue;
    events.push({ at: created, delta: 1 });
    if (routine.deletedAt !== null) events.push({ at: routine.deletedAt, delta: -1 });
  }
  events.sort((a, b) => a.at - b.at || b.delta - a.delta);
  let running = 0;
  let peak = 0;
  for (const event of events) {
    running += event.delta;
    peak = Math.max(peak, running);
  }
  return peak;
}

/** The metric behind every award, including Badge Collector. */
export function computeAwards(input: AwardInput): AwardComputation[] {
  const computed = computeSessions(input);
  const stored = new Map((input.awards ?? []).map((award) => [award.id, award]));
  const earnedOther = AWARDS.filter((award) => award.id !== "badge-collector").filter((award) => {
    const value = computed.get(award.id);
    const record = stored.get(award.id);
    return value?.earned === true || record?.earnedAt != null;
  }).length;
  return [
    ...AWARDS.filter((award) => award.id !== "badge-collector").map(
      (award) => computed.get(award.id) as AwardComputation,
    ),
    counted("badge-collector", earnedOther),
  ];
}

export type AwardChangeKind = "earned" | "upgraded" | "progress";

export interface AwardChange {
  award: AwardDefinition;
  /** The value to write; never below the stored one. */
  progress: number;
  /** The tier reached, never below the stored one. */
  tier: Tier | null;
  change: AwardChangeKind | null;
  /** True for a new award or a new tier; the session end or dashboard celebrates it. */
  celebrate: boolean;
}

/**
 * What to write for each award. Only forward movement is planned: the engine
 * never lowers a tier or a progress value, because awards are never taken
 * away (PRD 9.14). `change` is null when nothing needs writing.
 */
export function planAwardChanges(
  computed: readonly AwardComputation[],
  stored: readonly AwardRecord[],
): AwardChange[] {
  const byId = new Map(stored.map((award) => [award.id, award]));
  return computed.map((value) => {
    const award = awardById(value.id) as AwardDefinition;
    const record = byId.get(value.id);
    const storedRank = tierRank(record?.tier ?? null);
    const newRank = tierRank(value.tier);
    const storedProgress = record?.progress ?? 0;
    const storedEarned = record?.earnedAt != null;
    const earnedNow = value.earned && !storedEarned;
    const upgradedNow = value.tier !== null && newRank > storedRank;
    const progressMoved = value.progress > storedProgress;
    const tier = newRank >= storedRank ? value.tier : (record?.tier ?? null);
    const progress = Math.max(value.progress, storedProgress);
    const change: AwardChangeKind | null =
      earnedNow || upgradedNow
        ? storedEarned
          ? "upgraded"
          : "earned"
        : progressMoved
          ? "progress"
          : null;
    return {
      award,
      progress,
      tier,
      change,
      celebrate: change === "earned" || change === "upgraded",
    };
  });
}

/** Only the changes that need a write. */
export function pendingAwardChanges(
  computed: readonly AwardComputation[],
  stored: readonly AwardRecord[],
): AwardChange[] {
  return planAwardChanges(computed, stored).filter((change) => change.change !== null);
}

export function awardViewsFrom(
  stored: readonly AwardRecord[],
): { id: string; tier: Tier | null; progress: number; earned: boolean; unseen: boolean }[] {
  return AWARDS.map((award) => {
    const record = stored.find((candidate) => candidate.id === award.id);
    return {
      id: award.id,
      tier: record?.tier ?? null,
      progress: record?.progress ?? 0,
      earned: record?.earnedAt != null,
      unseen: record?.earnedAt != null && record.seenAt === null,
    };
  });
}
