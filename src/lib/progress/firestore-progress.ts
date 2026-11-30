import type {
  DocumentData,
  DocumentReference,
  DocumentSnapshot,
  Firestore,
  QueryConstraint,
} from "firebase/firestore";
import { activityItem, awardActivityId } from "./activity";
import { zoneHistoryFrom } from "./dates";
import type { AwardChange } from "./evaluate";
import type { NewActivityEntry, ProgressStore } from "./store";
import type {
  ActivityKind,
  ActivityPage,
  ActivityPageResult,
  AwardRecord,
  ProgressProfile,
  ProgressSession,
  RoutineFacts,
  StoredActivityEntry,
  Tier,
} from "./types";
import { ACTIVITY_KINDS, TIERS, tierRank } from "./types";

/**
 * The real store: `users/{uid}/activity`, `users/{uid}/awards`, and reads of
 * the session, routine and account records the progress engine needs (PRD
 * 9.12-9.14, TECH-STACK 8.1).
 *
 * Every write stamps its time with `serverTimestamp()`, and the rules require
 * it to equal `request.time`. The activity log is append-only: a write that
 * already exists is skipped, so retrying a session save or an award
 * evaluation never duplicates an entry. Award records only move forward.
 *
 * The Firebase SDK is imported dynamically: Firestore loads on the first
 * signed-in dashboard, not at app start (TECH-STACK 6).
 */

type FirestoreSdk = typeof import("firebase/firestore");

export interface FirestoreProgressStoreOptions {
  /** Defaults to `getFirestoreDb()`. */
  getDb?: () => Promise<Firestore>;
  /** Defaults to the current signed-in user. */
  getUserId?: () => Promise<string | null> | string | null;
  /** Defaults to checking Firebase Auth's `google.com` provider. */
  isGoogleUser?: () => Promise<boolean> | boolean;
  /** Tests supply a stand-in for the SDK; the app imports the real one. */
  sdk?: FirestoreSdk;
}

interface Resolved {
  db: Firestore;
  uid: string;
  sdk: FirestoreSdk;
}

function unauthenticated(): Error {
  return Object.assign(new Error("Sign in to load progress."), { code: "unauthenticated" });
}

function millis(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "object" || value === null) return null;
  const toMillis = (value as { toMillis?: unknown }).toMillis;
  return typeof toMillis === "function" ? (toMillis as () => number).call(value) : null;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function integer(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? Math.trunc(value) : null;
}

function isTier(value: unknown): value is Tier {
  return typeof value === "string" && (TIERS as readonly string[]).includes(value);
}

function isKind(value: unknown): value is ActivityKind {
  return typeof value === "string" && (ACTIVITY_KINDS as readonly string[]).includes(value);
}

const OUTCOMES = ["completed", "not-completed", "interrupted", "technical-issue"] as const;
type StoredOutcome = (typeof OUTCOMES)[number];

function isOutcome(value: unknown): value is StoredOutcome {
  return typeof value === "string" && (OUTCOMES as readonly string[]).includes(value);
}

function toSession(id: string, data: DocumentData): ProgressSession | null {
  const outcome = data.outcome;
  const place = data.place;
  const startedAt = millis(data.startedAt);
  const endedAt = millis(data.endedAt);
  const durationMinutes = integer(data.durationMinutes);
  if (!isOutcome(outcome)) return null;
  if (place !== "on-screen" && place !== "offline") return null;
  if (startedAt === null || endedAt === null || durationMinutes === null) return null;
  const extensions = Array.isArray(data.extensionsMinutes)
    ? data.extensionsMinutes.filter((value: unknown): value is number => typeof value === "number")
    : [];
  const plannedMinutes = Math.max(
    0,
    durationMinutes + extensions.reduce((sum, value) => sum + value, 0),
  );
  const storedWorked = integer(data.workedMinutes);
  // Records written before the machine stored worked time fall back to the
  // server elapsed time, still capped by the planned length.
  const workedMinutes =
    storedWorked !== null
      ? Math.min(plannedMinutes, Math.max(0, storedWorked))
      : Math.min(plannedMinutes, Math.max(0, Math.floor((endedAt - startedAt + 5_000) / 60_000)));
  const mode =
    data.mode === "relaxed" || data.mode === "focused" || data.mode === "locked-in"
      ? data.mode
      : null;
  return {
    id,
    outcome,
    place,
    mode,
    goal: text(data.goal) ?? undefined,
    summary: text(data.summary),
    durationMinutes,
    extensionsMinutes: extensions,
    workedMinutes,
    offTaskNudges: integer(data.offTaskNudges) ?? 0,
    idleNudges: integer(data.idleNudges) ?? 0,
    planGiven: data.planGiven === true,
    verdict:
      data.verdict === "done" || data.verdict === "unclear" || data.verdict === "not-done"
        ? data.verdict
        : null,
    completionSource:
      data.completionSource === "buddy" || data.completionSource === "user"
        ? data.completionSource
        : null,
    routineOccurrenceId: text(data.routineOccurrenceId),
    technicalIssue: text(data.technicalIssue),
    startedAt,
    endedAt,
  };
}

function toActivity(id: string, data: DocumentData): StoredActivityEntry | null {
  const kind = data.kind;
  const at = millis(data.at);
  if (!isKind(kind) || at === null) return null;
  const entry: StoredActivityEntry = { id, kind, at };
  const sessionId = text(data.sessionId);
  if (sessionId) entry.sessionId = sessionId;
  if (isOutcome(data.outcome)) entry.outcome = data.outcome;
  if (data.place === "on-screen" || data.place === "offline") entry.place = data.place;
  if (data.mode === "relaxed" || data.mode === "focused" || data.mode === "locked-in") {
    entry.mode = data.mode;
  }
  const minutes = integer(data.minutes);
  if (minutes !== null) entry.minutes = minutes;
  if (data.completionSource === "buddy" || data.completionSource === "user") {
    entry.completionSource = data.completionSource;
  }
  if (data.verdict === "done" || data.verdict === "unclear" || data.verdict === "not-done") {
    entry.verdict = data.verdict;
  }
  if (typeof data.planGiven === "boolean") entry.planGiven = data.planGiven;
  const offTask = integer(data.offTaskNudges);
  if (offTask !== null) entry.offTaskNudges = offTask;
  const idle = integer(data.idleNudges);
  if (idle !== null) entry.idleNudges = idle;
  const extensions = integer(data.extensionsCount);
  if (extensions !== null) entry.extensionsCount = extensions;
  const startedAt = millis(data.startedAt);
  if (startedAt !== null) entry.startedAt = startedAt;
  const issue = text(data.issue);
  if (issue) entry.issue = issue;
  const routineId = text(data.routineId);
  if (routineId) entry.routineId = routineId;
  const routineName = text(data.routineName);
  if (routineName) entry.routineName = routineName;
  const occurrenceId = text(data.occurrenceId);
  if (occurrenceId) entry.occurrenceId = occurrenceId;
  const occurrenceAt = millis(data.occurrenceAt);
  if (occurrenceAt !== null) entry.occurrenceAt = occurrenceAt;
  const awardId = text(data.awardId);
  if (awardId) entry.awardId = awardId;
  if (isTier(data.tier)) entry.tier = data.tier;
  if (data.change === "earned" || data.change === "upgraded") entry.change = data.change;
  return entry;
}

function toAward(id: string, data: DocumentData): AwardRecord {
  return {
    id,
    tier: isTier(data.tier) ? data.tier : null,
    progress: Math.max(0, integer(data.progress) ?? 0),
    earnedAt: millis(data.earnedAt),
    seenAt: millis(data.seenAt),
    claimedBy: text(data.claimedBy) ?? null,
    claimedAt: millis(data.claimedAt),
  };
}

function toRoutine(id: string, data: DocumentData): RoutineFacts {
  return {
    id,
    createdAt: millis(data.createdAt),
    deletedAt: millis(data.deletedAt),
  };
}

export function createFirestoreProgressStore(
  options: FirestoreProgressStoreOptions = {},
): ProgressStore {
  let resolved: Promise<Resolved> | null = null;

  async function defaultDb(): Promise<Firestore> {
    const { getFirestoreDb } = await import("~/lib/firebase");
    return getFirestoreDb();
  }

  async function defaultUserId(): Promise<string | null> {
    const { getFirebase } = await import("~/lib/firebase");
    return getFirebase().auth.currentUser?.uid ?? null;
  }

  async function defaultGoogleUser(): Promise<boolean> {
    const { getFirebase } = await import("~/lib/firebase");
    return (
      getFirebase().auth.currentUser?.providerData.some(
        (provider) => provider.providerId === "google.com",
      ) ?? false
    );
  }

  async function resolve(): Promise<Resolved> {
    const db = options.getDb ? await options.getDb() : await defaultDb();
    const uid = options.getUserId ? await options.getUserId() : await defaultUserId();
    if (!uid) throw unauthenticated();
    const sdk = options.sdk ?? (await import("firebase/firestore"));
    return { db, uid, sdk };
  }

  async function context(): Promise<Resolved> {
    if (!resolved) {
      resolved = resolve().catch((error: unknown) => {
        resolved = null;
        throw error;
      });
    }
    return resolved;
  }

  return {
    async readSession(sessionId) {
      const ctx = await context();
      const snapshot = await ctx.sdk.getDoc(
        ctx.sdk.doc(ctx.db, "users", ctx.uid, "sessions", sessionId),
      );
      if (!snapshot.exists()) return null;
      return toSession(snapshot.id, snapshot.data());
    },

    async readSessions() {
      const ctx = await context();
      const snapshot = await ctx.sdk.getDocs(
        ctx.sdk.collection(ctx.db, "users", ctx.uid, "sessions"),
      );
      return snapshot.docs
        .filter((record) => record.get("status") === "finished")
        .map((record) => toSession(record.id, record.data()))
        .filter((session): session is ProgressSession => session !== null);
    },

    async readActivityPage(page: ActivityPage) {
      const ctx = await context();
      const limit = Math.min(100, Math.max(1, Math.floor(page.limit ?? 25)));
      const constraints: QueryConstraint[] = [
        ctx.sdk.orderBy("at", "desc"),
        ctx.sdk.limit(limit + 1),
      ];
      if (page.before !== undefined) {
        // The document itself is the cursor, so entries that share the same
        // server time (an evaluation writes several at once) are never lost.
        const cursor = await ctx.sdk.getDoc(
          ctx.sdk.doc(ctx.db, "users", ctx.uid, "activity", page.before.id),
        );
        if (cursor.exists()) constraints.push(ctx.sdk.startAfter(cursor));
      }
      const snapshot = await ctx.sdk.getDocs(
        ctx.sdk.query(ctx.sdk.collection(ctx.db, "users", ctx.uid, "activity"), ...constraints),
      );
      const entries = snapshot.docs
        .map((record) => toActivity(record.id, record.data()))
        .filter((entry): entry is StoredActivityEntry => entry !== null);
      const items = entries.slice(0, limit).map(activityItem);
      const last = items[items.length - 1];
      return {
        items,
        nextBefore: entries.length > limit && last ? { at: last.at, id: last.id } : null,
      } satisfies ActivityPageResult;
    },

    async readActivity() {
      const ctx = await context();
      const snapshot = await ctx.sdk.getDocs(
        ctx.sdk.collection(ctx.db, "users", ctx.uid, "activity"),
      );
      return snapshot.docs
        .map((record) => toActivity(record.id, record.data()))
        .filter((entry): entry is StoredActivityEntry => entry !== null)
        .sort((a, b) => b.at - a.at);
    },

    async readAwards() {
      const ctx = await context();
      const snapshot = await ctx.sdk.getDocs(
        ctx.sdk.collection(ctx.db, "users", ctx.uid, "awards"),
      );
      return snapshot.docs.map((record) => toAward(record.id, record.data()));
    },

    async readProfile() {
      const ctx = await context();
      const snapshot = await ctx.sdk.getDoc(ctx.sdk.doc(ctx.db, "users", ctx.uid));
      const data = snapshot.exists() ? snapshot.data() : {};
      const buddy = data.buddy as { userName?: unknown; avatar?: { kind?: unknown } } | undefined;
      const personalizedBuddy =
        buddy !== undefined &&
        typeof buddy === "object" &&
        buddy !== null &&
        ((typeof buddy.userName === "string" && buddy.userName.trim() !== "Friend") ||
          buddy.avatar?.kind === "dicebear");
      const signedInWithGoogle = options.isGoogleUser
        ? await options.isGoogleUser()
        : await defaultGoogleUser();
      return {
        timeZone: text(data.timeZone) ?? "UTC",
        zoneHistory: zoneHistoryFrom(data.zoneHistory),
        personalizedBuddy,
        signedInWithGoogle,
      } satisfies ProgressProfile;
    },

    async readRoutines() {
      const ctx = await context();
      try {
        const snapshot = await ctx.sdk.getDocs(
          ctx.sdk.collection(ctx.db, "users", ctx.uid, "routines"),
        );
        return snapshot.docs.map((record) => toRoutine(record.id, record.data()));
      } catch {
        // Routine Builder must not fail the whole evaluation while the
        // routines work has not shipped its rules yet. Awards never move
        // down, so an empty read cannot take anything away.
        return [];
      }
    },

    async appendActivity(entries: readonly NewActivityEntry[]) {
      if (entries.length === 0) return;
      const ctx = await context();
      const { db, sdk, uid } = ctx;
      const refs = entries.map((entry) => sdk.doc(db, "users", uid, "activity", entry.id));
      await sdk.runTransaction(db, async (transaction) => {
        const snapshots = [];
        for (const ref of refs) snapshots.push(await transaction.get(ref));
        for (const [index, entry] of entries.entries()) {
          if (snapshots[index]?.exists()) continue;
          const { id: _id, ...fields } = entry;
          // The document id is the entry id (PRD 9.12), and occurrence and
          // start times are integer milliseconds like the routines entries.
          transaction.set(refs[index] as DocumentReference, {
            ...fields,
            at: sdk.serverTimestamp(),
          });
        }
      });
    },

    async writeAwards(changes: readonly AwardChange[]) {
      const writes = changes.filter((change) => change.change !== null);
      if (writes.length === 0) return [];
      const ctx = await context();
      const { db, sdk, uid } = ctx;
      let applied: AwardChange[] = [];
      await sdk.runTransaction(db, async (transaction) => {
        const plans: {
          change: AwardChange;
          awardRef: DocumentReference;
          existing: DocumentSnapshot;
          activityRef: DocumentReference | null;
          activityExists: boolean;
        }[] = [];
        // All reads before any write (Firestore transactions require it).
        for (const change of writes) {
          const awardRef = sdk.doc(db, "users", uid, "awards", change.award.id);
          const existing = await transaction.get(awardRef);
          let activityRef = null;
          let activityExists = false;
          if (change.celebrate) {
            activityRef = sdk.doc(
              db,
              "users",
              uid,
              "activity",
              awardActivityId(change.award.id, change.tier),
            );
            activityExists = (await transaction.get(activityRef)).exists();
          }
          plans.push({ change, awardRef, existing, activityRef, activityExists });
        }
        const appliedNow: AwardChange[] = [];
        for (const plan of plans) {
          const { change, existing } = plan;
          const kind = change.change;
          if (kind === null) continue;
          const existingTier =
            existing.exists() && isTier(existing.get("tier"))
              ? (existing.get("tier") as Tier)
              : null;
          const existingProgress = existing.exists() ? (integer(existing.get("progress")) ?? 0) : 0;
          const existingEarned = existing.exists() && existing.get("earnedAt") != null;
          const newRank = tierRank(change.tier);
          if (existing.exists()) {
            if (newRank < tierRank(existingTier)) continue;
            if (kind === "progress" && change.progress <= existingProgress) continue;
            // An earn only counts once, and an upgrade only moves forward.
            // Neither gate may require a tier rank above zero: a one-off
            // award (rank 0) earned over its own progress record is a new
            // earn, not a sideways move.
            if (kind === "earned" && existingEarned) continue;
            if (kind === "upgraded" && newRank <= tierRank(existingTier)) continue;
            transaction.update(plan.awardRef, {
              tier: change.tier,
              progress: Math.max(change.progress, existingProgress),
              ...(kind === "earned" ? { earnedAt: sdk.serverTimestamp() } : {}),
              ...(kind === "upgraded" ? { seenAt: null } : {}),
            });
          } else {
            const earned = kind !== "progress";
            transaction.set(plan.awardRef, {
              id: change.award.id,
              tier: change.tier,
              progress: change.progress,
              earnedAt: earned ? sdk.serverTimestamp() : null,
              seenAt: null,
            });
          }
          if (plan.activityRef && !plan.activityExists && kind !== "progress") {
            transaction.set(plan.activityRef, {
              kind: "award",
              awardId: change.award.id,
              tier: change.tier,
              change: kind,
              at: sdk.serverTimestamp(),
            });
          }
          appliedNow.push(change);
        }
        applied = appliedNow;
      });
      return applied;
    },

    async markAwardsSeen(awardIds) {
      const ctx = await context();
      const { db, sdk, uid } = ctx;
      const snapshot = await sdk.getDocs(sdk.collection(db, "users", uid, "awards"));
      const wanted = awardIds ? new Set(awardIds) : null;
      const batch = sdk.writeBatch(db);
      let writes = 0;
      for (const record of snapshot.docs) {
        if (wanted && !wanted.has(record.id)) continue;
        if (record.get("earnedAt") == null || record.get("seenAt") != null) continue;
        batch.update(sdk.doc(db, "users", uid, "awards", record.id), {
          seenAt: sdk.serverTimestamp(),
        });
        writes += 1;
      }
      if (writes > 0) await batch.commit();
    },

    async claimAwards(awardIds, holder, { now, leaseMs }) {
      const ids = [...new Set(awardIds)];
      if (ids.length === 0) return [];
      const ctx = await context();
      const { db, sdk, uid } = ctx;
      let held: string[] = [];
      // A transaction reads each record from the server and retries when
      // another tab's claim lands first, so the second one always sees it.
      await sdk.runTransaction(db, async (transaction) => {
        const records = [];
        for (const id of ids) {
          const ref = sdk.doc(db, "users", uid, "awards", id);
          records.push({ id, ref, snapshot: await transaction.get(ref) });
        }
        const mine: string[] = [];
        for (const { id, ref, snapshot } of records) {
          if (!snapshot.exists()) continue;
          if (snapshot.get("earnedAt") == null || snapshot.get("seenAt") != null) continue;
          const by = text(snapshot.get("claimedBy"));
          const at = millis(snapshot.get("claimedAt"));
          const free = !by || at === null || at + leaseMs <= now;
          if (by !== holder && !free) continue;
          transaction.update(ref, { claimedBy: holder, claimedAt: sdk.serverTimestamp() });
          mine.push(id);
        }
        held = mine;
      });
      return held;
    },
  };
}
