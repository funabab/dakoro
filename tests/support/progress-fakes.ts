import { type ActivityDraft, activityItem, awardActivityId } from "~/lib/progress/activity";
import type { AwardChange } from "~/lib/progress/evaluate";
import type { NewActivityEntry, ProgressStore } from "~/lib/progress/store";
import type {
  ActivityPage,
  ActivityPageResult,
  AwardRecord,
  ProgressProfile,
  ProgressSession,
  RoutineFacts,
  StoredActivityEntry,
} from "~/lib/progress/types";
import { tierRank } from "~/lib/progress/types";

/**
 * In-memory progress store for tests and UI development. It follows the real
 * store's rules: entries are stamped with the fake server time, appends are
 * idempotent by id, and awards and their values only move forward.
 */

export interface FakeProgressStoreOptions {
  /** The fake server clock, in milliseconds. Defaults to 0. */
  now?: () => number;
  timeZone?: string;
  personalizedBuddy?: boolean;
  signedInWithGoogle?: boolean;
  sessions?: readonly ProgressSession[];
  activity?: readonly StoredActivityEntry[];
  awards?: readonly AwardRecord[];
  routines?: readonly RoutineFacts[];
}

export interface FakeProgressStore extends ProgressStore {
  readonly clock: { now: number };
  setNow(at: number): void;
  seedSession(session: ProgressSession): void;
  seedActivity(entry: StoredActivityEntry): void;
  seedAward(award: AwardRecord): void;
  seedRoutine(routine: RoutineFacts): void;
  setProfile(profile: Partial<ProgressProfile>): void;
  addActivity(entry: ActivityDraft): void;
  awardRecord(id: string): AwardRecord | undefined;
  activityEntries(): readonly StoredActivityEntry[];
}

export function createFakeProgressStore(options: FakeProgressStoreOptions = {}): FakeProgressStore {
  const clock = { now: 0 };
  const sessions = [...(options.sessions ?? [])];
  const activity = [...(options.activity ?? [])];
  const awards = [...(options.awards ?? [])];
  const routines = [...(options.routines ?? [])];
  const profile: ProgressProfile = {
    timeZone: options.timeZone ?? "UTC",
    personalizedBuddy: options.personalizedBuddy ?? false,
    signedInWithGoogle: options.signedInWithGoogle ?? false,
  };

  function currentTime(): number {
    return options.now ? options.now() : clock.now;
  }

  function storeAward(change: AwardChange): boolean {
    const index = awards.findIndex((award) => award.id === change.award.id);
    const existing = index >= 0 ? awards[index] : undefined;
    const existingProgress = existing?.progress ?? 0;
    const existingRank = tierRank(existing?.tier ?? null);
    if (change.change === null) return false;
    if (existing) {
      if (tierRank(change.tier) < existingRank) return false;
      if (change.change === "progress") {
        if (change.progress <= existingProgress) return false;
      } else if (change.change === "earned") {
        // An earn is a new state, even for a one-off award whose tier rank is
        // 0: a progress-only record must not swallow it.
        if (existing.earnedAt !== null) return false;
      } else if (tierRank(change.tier) <= existingRank) {
        return false;
      }
      awards[index] = {
        ...existing,
        tier: change.tier,
        progress: Math.max(change.progress, existingProgress),
        earnedAt: change.change === "earned" ? currentTime() : existing.earnedAt,
        seenAt: change.change === "upgraded" ? null : existing.seenAt,
      };
    } else {
      const earned = change.change !== "progress";
      awards.push({
        id: change.award.id,
        tier: change.tier,
        progress: change.progress,
        earnedAt: earned ? currentTime() : null,
        seenAt: null,
      });
    }
    if (change.change === "earned" || change.change === "upgraded") {
      const id = awardActivityId(change.award.id, change.tier);
      if (!activity.some((entry) => entry.id === id)) {
        activity.push({
          id,
          kind: "award",
          at: currentTime(),
          awardId: change.award.id,
          tier: change.tier,
          change: change.change,
        });
      }
    }
    return true;
  }

  return {
    clock,
    setNow(at) {
      clock.now = at;
    },
    seedSession(session) {
      sessions.push(session);
    },
    seedActivity(entry) {
      activity.push(entry);
    },
    seedAward(award) {
      awards.push(award);
    },
    seedRoutine(routine) {
      routines.push(routine);
    },
    setProfile(update) {
      Object.assign(profile, update);
    },
    addActivity(entry) {
      if (!entry.id) throw new Error("A seeded entry needs an id.");
      if (activity.some((candidate) => candidate.id === entry.id)) return;
      activity.push({ ...entry, id: entry.id, at: currentTime() });
    },
    awardRecord(id) {
      return awards.find((award) => award.id === id);
    },
    activityEntries() {
      return activity;
    },

    async readSession(sessionId) {
      return sessions.find((session) => session.id === sessionId) ?? null;
    },
    async readSessions() {
      return [...sessions];
    },
    async readActivityPage(page: ActivityPage) {
      const limit = Math.min(100, Math.max(1, page.limit ?? 25));
      const sorted = [...activity].sort((a, b) => b.at - a.at || a.id.localeCompare(b.id));
      const before = page.before;
      const filtered =
        before === undefined
          ? sorted
          : sorted.filter(
              (entry) => entry.at < before.at || (entry.at === before.at && entry.id > before.id),
            );
      const items = filtered.slice(0, limit).map(activityItem);
      const last = items[items.length - 1];
      return {
        items,
        nextBefore: filtered.length > limit && last ? { at: last.at, id: last.id } : null,
      } satisfies ActivityPageResult;
    },
    async readActivity() {
      return [...activity].sort((a, b) => b.at - a.at);
    },
    async readAwards() {
      return [...awards];
    },
    async readProfile() {
      return { ...profile };
    },
    async readRoutines() {
      return [...routines];
    },
    async appendActivity(entries: readonly NewActivityEntry[]) {
      for (const entry of entries) {
        if (activity.some((candidate) => candidate.id === entry.id)) continue;
        activity.push({ ...entry, at: currentTime() });
      }
    },
    async writeAwards(changes) {
      return changes.filter((change) => storeAward(change));
    },
    async markAwardsSeen(awardIds) {
      const wanted = awardIds ? new Set(awardIds) : null;
      for (const award of awards) {
        if (wanted && !wanted.has(award.id)) continue;
        if (award.earnedAt === null || award.seenAt !== null) continue;
        award.seenAt = currentTime();
      }
    },
    async claimAwards(awardIds, holder, { now, leaseMs }) {
      const held: string[] = [];
      for (const id of new Set(awardIds)) {
        const award = awards.find((candidate) => candidate.id === id);
        if (!award || award.earnedAt === null || award.seenAt !== null) continue;
        const free =
          !award.claimedBy || award.claimedAt == null || award.claimedAt + leaseMs <= now;
        if (award.claimedBy !== holder && !free) continue;
        award.claimedBy = holder;
        award.claimedAt = currentTime();
        held.push(id);
      }
      return held;
    },
  };
}
