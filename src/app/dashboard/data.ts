import type { EarnedAward } from "../awards/AwardBadge";
import { type AwardEngine, createDefaultAwardEngine } from "../awards/engine";
import type { ActivityEntry, Occurrence, RecentSession } from "./types";

/**
 * The dashboard's data, one small typed function per source (PRD 9.3).
 *
 * Nothing is stored under these paths yet: sessions, routines and the
 * activity log are built in their own batches, so every function returns what
 * this account has today, which is nothing. Each one keeps the signature its
 * source will need and names the Firestore collection it will read, so the
 * session, routine and activity work only swaps a body, never a caller.
 */
export interface CheckInSummary {
  /** Completed sessions per day, oldest first, ending today. */
  checkIns: readonly number[];
  streak: number;
  doneToday: boolean;
}

export interface DashboardSnapshot {
  recent: readonly RecentSession[];
  upcoming: readonly Occurrence[];
  activity: readonly ActivityEntry[];
  checkIns: CheckInSummary;
  /** Awards earned outside a session, celebrated on arrival (PRD 9.3). */
  awards: readonly EarnedAward[];
}

/**
 * The last completed sessions, newest first, for Again (PRD 9.4).
 * Reads `users/{uid}/sessions` where `outcome == "completed"`.
 */
export async function readRecentSessions(_uid: string): Promise<RecentSession[]> {
  return [];
}

/**
 * Routine occurrences from today onward, in order (PRD 9.11).
 * Reads `users/{uid}/routines` and expands their repeat rules.
 */
export async function readUpcoming(_uid: string, _today: string): Promise<Occurrence[]> {
  return [];
}

/**
 * The activity log's newest entries (PRD 9.12).
 * Reads `users/{uid}/activity`, newest first.
 */
export async function readActivity(_uid: string): Promise<ActivityEntry[]> {
  return [];
}

/**
 * The check-in graph and streak (PRD 9.13), from completed session records
 * only. Reads `users/{uid}/sessions`.
 */
export async function readCheckIns(_uid: string, _today: string): Promise<CheckInSummary> {
  return { checkIns: [], streak: 0, doneToday: false };
}

/**
 * Awards earned outside a session and not yet seen (PRD 9.3), for the one
 * card and the one carousel (owner, 2026-11-29).
 *
 * TODO(#16): the seam is `AwardEngine.unseen`; the default returns none
 * until the progress engine's `readUnseenAward` / `readAwards` land. The
 * screen never reads awards itself.
 */
export async function readUnseenAward(
  uid: string,
  engine: AwardEngine = createDefaultAwardEngine(),
): Promise<readonly EarnedAward[]> {
  return engine.unseen(uid);
}

/** Everything the dashboard shows, loaded together for one account and day. */
export async function loadDashboard(
  uid: string,
  today: string,
  engine: AwardEngine = createDefaultAwardEngine(),
): Promise<DashboardSnapshot> {
  const [recent, upcoming, activity, checkIns, awards] = await Promise.all([
    readRecentSessions(uid),
    readUpcoming(uid, today),
    readActivity(uid),
    readCheckIns(uid, today),
    readUnseenAward(uid, engine),
  ]);
  return { recent, upcoming, activity, checkIns, awards };
}

export const EMPTY_SNAPSHOT: DashboardSnapshot = {
  recent: [],
  upcoming: [],
  activity: [],
  checkIns: { checkIns: [], streak: 0, doneToday: false },
  awards: [],
};
