import type { ActivityDraft } from "./activity";
import type { AwardChange } from "./evaluate";
import type {
  ActivityPage,
  ActivityPageResult,
  AwardRecord,
  ProgressProfile,
  ProgressSession,
  RoutineFacts,
  StoredActivityEntry,
} from "./types";

/**
 * Everything the progress engine reads and writes, as one small interface.
 * The real implementation talks to Firestore; `createFakeProgressStore` keeps
 * it in memory for tests and UI development. Times written here are always
 * server timestamps (`request.time`), never the device clock (TECH-STACK 8.1).
 */

/** An activity entry with no time yet; the store stamps it on write. */
export type NewActivityEntry = ActivityDraft & { id: string };

export interface ProgressStore {
  /** One finished session, with its server-stamped times. */
  readSession(sessionId: string): Promise<ProgressSession | null>;
  readSessions(): Promise<ProgressSession[]>;
  readActivityPage(page: ActivityPage): Promise<ActivityPageResult>;
  /** Every entry, for award evaluation. */
  readActivity(): Promise<StoredActivityEntry[]>;
  readAwards(): Promise<AwardRecord[]>;
  readProfile(): Promise<ProgressProfile>;
  readRoutines(): Promise<RoutineFacts[]>;
  appendActivity(entries: readonly NewActivityEntry[]): Promise<void>;
  /**
   * Writes award records and their "earned/upgraded" activity entries
   * together. Returns only the changes actually written: a change another
   * device applied first is skipped and is not returned, so it is never
   * celebrated a second time.
   */
  writeAwards(changes: readonly AwardChange[]): Promise<readonly AwardChange[]>;
  /** Marks earned awards seen; omitted ids mark every unseen one. */
  markAwardsSeen(awardIds?: readonly string[]): Promise<void>;
  /**
   * Claims the celebration of unseen awards for one holder (a tab), in one
   * transaction, and returns the ids that holder now holds. An award is
   * taken when nobody holds it, when the holder already does (the claim is
   * renewed), or when the last claim is older than `leaseMs` at `now`.
   * Anything else belongs to another tab and is left out. Two holders
   * claiming at once can never both get the same award.
   */
  claimAwards(
    awardIds: readonly string[],
    holder: string,
    options: { now: number; leaseMs: number },
  ): Promise<string[]>;
}
