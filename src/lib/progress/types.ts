import type {
  CompletionSource,
  SessionMode,
  SessionOutcome,
  SessionPlace,
  SessionVerdict,
} from "~/features/session/machine/types";
import type { ZoneChange, ZoneLike } from "./dates";

/**
 * The progress model: the permanent activity log, the check-in graph and the
 * achievements engine (PRD 9.12, 9.13, 9.14, Appendix B).
 *
 * Everything here is logic only. Firestore, the signed-in user and the server
 * clock are injected through a `ProgressStore`, so the engine runs in Node
 * against fakes. The activity log is the only permanent record of what the
 * user did; sessions, routines and awards are worked out from it and from the
 * immutable session records.
 */

/** The four award tiers, in the order they are reached (PRD B.1). */
export const TIERS = ["bronze", "silver", "gold", "diamond"] as const;
export type Tier = (typeof TIERS)[number];

export const TIER_LABEL: Record<Tier, string> = {
  bronze: "Bronze",
  silver: "Silver",
  gold: "Gold",
  diamond: "Diamond",
};

/** 0 for a one-off award, 1 for bronze, 4 for diamond. */
export function tierRank(tier: Tier | null): number {
  return tier === null ? 0 : TIERS.indexOf(tier) + 1;
}

/** Every kind of entry the activity log can hold (PRD 9.12). */
export type ActivityKind =
  | "session-completed"
  | "session-not-completed"
  | "session-interrupted"
  | "session-technical-issue"
  | "session-extended"
  | "routine-missed"
  | "routine-skipped"
  | "routine-created"
  | "routine-changed"
  | "routine-deleted"
  | "award";

export const ACTIVITY_KINDS: readonly ActivityKind[] = [
  "session-completed",
  "session-not-completed",
  "session-interrupted",
  "session-technical-issue",
  "session-extended",
  "routine-missed",
  "routine-skipped",
  "routine-created",
  "routine-changed",
  "routine-deleted",
  "award",
];

/**
 * One activity entry as it is stored under `users/{uid}/activity`. `at` is
 * always the server time of the write (TECH-STACK 8.1). Fields are optional
 * and their presence is fixed per kind; `isActivityKind` in `activity.ts`
 * checks the shape before a write.
 */
export interface StoredActivityEntry {
  id: string;
  kind: ActivityKind;
  /** Server time of the entry, in milliseconds. */
  at: number;

  // Sessions
  sessionId?: string;
  outcome?: Exclude<SessionOutcome, "cancelled">;
  place?: SessionPlace;
  mode?: SessionMode | null;
  /** The session's worked length, in whole minutes. */
  minutes?: number;
  completionSource?: CompletionSource | null;
  verdict?: SessionVerdict | null;
  planGiven?: boolean;
  offTaskNudges?: number;
  idleNudges?: number;
  /** How many extensions the session had. */
  extensionsCount?: number;
  startedAt?: number;
  issue?: string | null;

  // Routines
  routineId?: string | null;
  routineName?: string;
  routineOccurrenceId?: string | null;
  occurrenceId?: string | null;
  /** When the occurrence was scheduled; the entry itself is written later. */
  occurrenceAt?: number | null;

  // Awards
  awardId?: string;
  tier?: Tier | null;
  change?: "earned" | "upgraded";
}

/** What the UI shows for one activity entry. Icons and dates stay in the UI. */
export interface ActivityItem {
  id: string;
  kind: ActivityKind;
  at: number;
  tone: "done" | "award" | "neutral" | "missed";
  title: string;
  detail: string | null;
  entry: StoredActivityEntry;
}

/**
 * A page of activity, newest first (PRD 9.12). The cursor carries the id as
 * well as the time because a transaction (such as one evaluation earning
 * several awards) writes several entries with the same server time.
 */
export interface ActivityCursor {
  at: number;
  id: string;
}

export interface ActivityPage {
  /** Return entries older than this cursor; omit for the newest. */
  before?: ActivityCursor;
  /** Defaults to 25; capped at 100. */
  limit?: number;
}

export interface ActivityPageResult {
  items: ActivityItem[];
  /** The `before` cursor for the next page, when there may be more. */
  nextBefore: ActivityCursor | null;
}

/** The days and counts behind the check-in graph (PRD 9.13). */
export interface CheckInDay {
  /** The day in the user's recorded zone, as `YYYY-MM-DD`. */
  day: string;
  /** Completed sessions that day. Missed, skipped and unfinished never count. */
  count: number;
}

export interface CheckInSummary {
  /** Today, in the user's recorded zone. */
  today: string;
  /** The recorded zone in force today, for clock times (PRD 9.15). */
  timeZone: string;
  /** That zone with the ones it replaced: what days are counted in. */
  zones?: ZoneLike;
  /** One entry per day, oldest first, ending today. */
  days: readonly CheckInDay[];
  /** Consecutive days with a completed session, ending today or yesterday. */
  streak: number;
  /** The longest run of consecutive check-in days, ever. Awards use this. */
  longestStreak: number;
  /** Whether a session was completed today. */
  doneToday: boolean;
}

export interface CheckInRange {
  /** Today, as `YYYY-MM-DD` in the recorded zone. Defaults to the store's now. */
  today?: string;
  /** How many days to return, today included. Defaults to 126 (18 weeks). */
  days?: number;
  /**
   * Finished sessions already loaded by the caller (the activity screen
   * needs them for goals), so the store is not asked for them twice.
   */
  sessions?: readonly ProgressSession[];
}

export interface StreakSummary {
  current: number;
  longest: number;
  doneToday: boolean;
  today: string;
}

/**
 * One finished session as the progress engine needs it (PRD 9.7). Every time
 * is server stamped; the engine never reads the device clock for a stored
 * value.
 */
export interface ProgressSession {
  id: string;
  outcome: Exclude<SessionOutcome, "cancelled">;
  place: SessionPlace;
  mode: SessionMode | null;
  /**
   * The goal in full, as the session record stores it (PRD 9.7). Optional
   * because the awards engine never needs it and older readers omitted it.
   */
  goal?: string;
  /** The judge's one to three sentence summary, when it gave one. */
  summary?: string | null;
  durationMinutes: number;
  extensionsMinutes: readonly number[];
  /**
   * The time the timed part actually ran, in whole minutes, recorded from the
   * machine's monotonic clock. It excludes the end flow (TECH-STACK 8.2).
   * Older records without it fall back to the server elapsed time.
   */
  workedMinutes: number;
  offTaskNudges: number;
  idleNudges: number;
  planGiven: boolean;
  verdict: SessionVerdict | null;
  completionSource: CompletionSource | null;
  routineOccurrenceId: string | null;
  technicalIssue: string | null;
  startedAt: number;
  endedAt: number;
}

/** A routine as the awards engine needs it (PRD 9.11). */
export interface RoutineFacts {
  id: string;
  /** Server time the routine was created; null when unreadable. */
  createdAt: number | null;
  /** Server time of the soft delete; null while it is still active. */
  deletedAt: number | null;
}

/** The account facts that do not come from a session or the log. */
export interface ProgressProfile {
  /** The recorded IANA zone (PRD 9.2). */
  timeZone: string;
  /** Zones it replaced and when each stopped applying (PRD 9.15). */
  zoneHistory?: readonly ZoneChange[];
  /** True when the user changed the default name or avatar (Meet Buddy). */
  personalizedBuddy: boolean;
  /** True when the account is signed in with Google (Safe Harbour). */
  signedInWithGoogle: boolean;
}

/** A stored award (PRD 9.14). Never taken away, only improved. */
export interface AwardRecord {
  id: string;
  tier: Tier | null;
  /** The award's measured value, in its own unit (sessions, days, hours, ...). */
  progress: number;
  /** Server time it was first earned; null while it is still locked. */
  earnedAt: number | null;
  /** Server time the celebration was seen; null means unseen. */
  seenAt: number | null;
  /** The tab that is showing its celebration, and the server time it said so. */
  claimedBy?: string | null;
  claimedAt?: number | null;
}

/** Why awards were evaluated. The trigger decides when the result is shown. */
export type AwardTrigger =
  | { kind: "app-open" }
  | {
      kind: "session";
      sessionId: string;
      /**
       * The routine this session came from. Optional: the engine derives it
       * from the session's `routineOccurrenceId` (`${routineId}_${start}`).
       */
      routineId?: string | null;
    }
  | { kind: "routine-created" }
  | { kind: "sign-in" }
  | { kind: "manual" };

/** One award the user has just earned or upgraded, ready to celebrate. */
export interface AwardCelebration {
  awardId: string;
  title: string;
  tier: Tier | null;
  change: "earned" | "upgraded";
}

export interface AwardEvaluation {
  trigger: AwardTrigger;
  /** Awards earned or upgraded by this run, in catalog order. */
  celebrated: readonly AwardCelebration[];
  /** Every award whose stored value moved, celebration or not. */
  changed: readonly string[];
}

/** One award as the UI lists it, locked or earned (PRD 9.14). */
export interface AwardView {
  id: string;
  title: string;
  set: string;
  /** The tier reached, or null while locked or for a one-off award. */
  tier: Tier | null;
  rank: number;
  earned: boolean;
  /** The measured value, in the award's unit (sessions, days, hours, ...). */
  progress: number;
  /** What the next tier (or the one-off) needs; null at the top tier. */
  target: number | null;
  unit: readonly [one: string, many: string] | null;
  steps: number | null;
  /** True when an earned or upgraded award has not been celebrated yet. */
  unseen: boolean;
}

/** The row the dashboard shows for an unseen award (PRD 9.3). */
export interface UnseenAward {
  awardId: string;
  title: string;
  tier: Tier | null;
  earnedAt: number;
}

/** One time an award was earned or upgraded, as the tier ladder shows it. */
export interface AwardHistoryItem {
  awardId: string;
  /** Null for a one-off award. */
  tier: Tier | null;
  /** The calendar day it happened, in the recorded zone. */
  day: string;
}

/** Every award activity entry, with the zone its days were counted in. */
export interface AwardHistory {
  timeZone: string;
  zones?: ZoneLike;
  items: readonly AwardHistoryItem[];
}
