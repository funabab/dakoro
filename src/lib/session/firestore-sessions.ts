import type { Firestore } from "firebase/firestore";
import type { SessionRecord, SessionStartRecord } from "~/features/session/machine/types";
import {
  isRecordStale,
  isSlotFree,
  SessionOutcomeConflictError,
  type SessionRecordStore,
  SessionSlotLostError,
  SessionSlotTakenError,
  type SessionStartOptions,
  type SlotSnapshot,
} from "./persistence";

/**
 * The real store for session records (PRD 9.7, TECH-STACK 8.1). Paths:
 *
 * - `users/{uid}/sessions/{sessionId}`: one record per session. The start
 *   document holds only the setup; the finish adds the outcome. The activity
 *   log, the plan and the "What got in the way?" answer never reach Firestore.
 * - `users/{uid}/sessionState/current`: the one-session slot. `start` claims it
 *   in a transaction together with the record, every heartbeat refreshes both,
 *   and `finish` deletes it. The rules also refuse a claim while the previous
 *   slot's heartbeat is fresh, so two tabs cannot both win.
 *
 * All functions are imported dynamically: Firestore loads on the first signed
 * in session, not at app start (TECH-STACK 6).
 */

type FirestoreSdk = typeof import("firebase/firestore");

export interface FirestoreSessionStoreOptions {
  /** Defaults to `getFirestoreDb()`. */
  getDb?: () => Promise<Firestore>;
  /** Defaults to the current signed-in user. */
  getUserId?: () => Promise<string | null> | string | null;
  /** Tests supply a stand-in for the SDK; the app imports the real one. */
  sdk?: FirestoreSdk;
  /** First delay before reopening the slot watcher. Doubles up to 30 s. */
  retryDelayMs?: number;
}

const MAX_WATCH_RETRY_MS = 30_000;

interface Resolved {
  db: Firestore;
  uid: string;
  sdk: FirestoreSdk;
}

function unauthenticated(): Error {
  return Object.assign(new Error("Sign in to record a session."), { code: "unauthenticated" });
}

/** The start document, without the server times (the store adds those). */
export function sessionStartData(record: SessionStartRecord): Record<string, unknown> {
  return {
    id: record.id,
    goal: record.goal,
    keyNames: [...record.keyNames],
    place: record.place,
    mode: record.mode,
    durationMinutes: record.durationMinutes,
    routineOccurrenceId: record.routineOccurrenceId,
    planGiven: record.planGiven,
    status: "active",
  };
}

/**
 * The finish update. It deliberately leaves out the activity log, the plan,
 * the "What got in the way?" answer and anything from the screen (PRD 9.7).
 */
export function sessionFinishData(record: SessionRecord): Record<string, unknown> {
  return {
    status: "finished",
    outcome: record.outcome,
    verdict: record.verdict,
    summary: record.summary,
    completionSource: record.completionSource,
    extensionsMinutes: [...record.extensionsMinutes],
    workedMinutes: record.workedMinutes,
    offTaskNudges: record.offTaskNudges,
    idleNudges: record.idleNudges,
    technicalIssue: record.technicalIssue,
  };
}

export function createFirestoreSessionStore(
  options: FirestoreSessionStoreOptions = {},
): SessionRecordStore {
  const retryDelayMs = options.retryDelayMs ?? 1_000;
  let resolved: Promise<Resolved> | null = null;

  async function resolve(): Promise<Resolved> {
    const db = options.getDb ? await options.getDb() : await defaultDb();
    const uid = options.getUserId ? await options.getUserId() : await defaultUserId();
    if (!uid) throw unauthenticated();
    const sdk = options.sdk ?? (await import("firebase/firestore"));
    return { db, uid, sdk };
  }

  async function defaultDb(): Promise<Firestore> {
    const { getFirestoreDb } = await import("~/lib/firebase");
    return getFirestoreDb();
  }

  async function defaultUserId(): Promise<string | null> {
    const { getFirebase } = await import("~/lib/firebase");
    return getFirebase().auth.currentUser?.uid ?? null;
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

  function slotPath({ db, uid, sdk }: Resolved) {
    return sdk.doc(db, "users", uid, "sessionState", "current");
  }

  function paths(ctx: Resolved, sessionId: string) {
    return {
      session: ctx.sdk.doc(ctx.db, "users", ctx.uid, "sessions", sessionId),
      slot: slotPath(ctx),
    };
  }

  function slotOf(snapshot: { exists(): boolean; data(): unknown }): SlotSnapshot | null {
    return snapshot.exists() ? (snapshot.data() as SlotSnapshot) : null;
  }

  return {
    async start(record, startOptions: SessionStartOptions) {
      const ctx = await context();
      const { db, sdk } = ctx;
      const { session, slot } = paths(ctx, record.id);
      await sdk.runTransaction(db, async (transaction) => {
        const snapshot = await transaction.get(slot);
        const current = slotOf(snapshot);
        if (current?.sessionId === record.id) {
          // The SDK reruns the update function when a commit's response is
          // lost. If the slot already holds this session's own id, that first
          // commit landed: the record exists and this is the user's own
          // session, not a takeover (PRD 9.7, TECH-STACK 8.1).
          const sessionSnapshot = await transaction.get(session);
          if (sessionSnapshot.exists()) return;
        } else if (!isSlotFree(current, startOptions.now, startOptions.heartbeatTimeoutMs)) {
          throw new SessionSlotTakenError();
        }
        transaction.set(session, {
          ...sessionStartData(record),
          startedAt: sdk.serverTimestamp(),
          heartbeatAt: sdk.serverTimestamp(),
        });
        transaction.set(slot, {
          sessionId: record.id,
          heartbeatAt: sdk.serverTimestamp(),
        });
      });
    },

    async heartbeat(sessionId) {
      const ctx = await context();
      const { db, sdk } = ctx;
      const { session, slot } = paths(ctx, sessionId);
      await sdk.runTransaction(db, async (transaction) => {
        const slotSnapshot = await transaction.get(slot);
        // Only the session holding the slot may keep its record fresh. A tab
        // that wakes after a takeover must not run a second active session.
        if (!slotSnapshot.exists() || slotSnapshot.get("sessionId") !== sessionId) {
          throw new SessionSlotLostError();
        }
        transaction.update(session, { heartbeatAt: sdk.serverTimestamp() });
        transaction.update(slot, { heartbeatAt: sdk.serverTimestamp() });
      });
    },

    async finish(record) {
      const ctx = await context();
      const { db, sdk } = ctx;
      const { session, slot } = paths(ctx, record.id);
      await sdk.runTransaction(db, async (transaction) => {
        const sessionSnapshot = await transaction.get(session);
        const slotSnapshot = await transaction.get(slot);
        if (!sessionSnapshot.exists()) throw new Error("This session record no longer exists.");
        if (sessionSnapshot.get("status") === "finished") {
          // A retry after an unknown response resolves only when it is really
          // this session's own saved outcome. Another device may have settled
          // the record as Interrupted; the user's result must surface instead
          // of appearing saved.
          const storedOutcome = sessionSnapshot.get("outcome");
          const storedVerdict = sessionSnapshot.get("verdict") ?? null;
          if (storedOutcome !== record.outcome || storedVerdict !== (record.verdict ?? null)) {
            throw new SessionOutcomeConflictError(storedOutcome);
          }
        } else {
          transaction.update(session, {
            ...sessionFinishData(record),
            endedAt: sdk.serverTimestamp(),
          });
        }
        if (slotSnapshot.exists() && slotSnapshot.get("sessionId") === record.id) {
          transaction.delete(slot);
        }
      });
    },

    async settleStale(options: SessionStartOptions) {
      const ctx = await context();
      const { db, sdk } = ctx;
      const sessions = sdk.collection(db, "users", ctx.uid, "sessions");
      const slot = slotPath(ctx);
      const snapshot = await sdk.getDocs(sdk.query(sessions, sdk.where("status", "==", "active")));
      const settled: string[] = [];
      for (const record of snapshot.docs) {
        if (!isRecordStale(record.get("heartbeatAt"), options.now, options.heartbeatTimeoutMs)) {
          continue;
        }
        try {
          const won = await sdk.runTransaction(db, async (transaction) => {
            const fresh = await transaction.get(record.ref);
            const slotSnapshot = await transaction.get(slot);
            if (!fresh.exists() || fresh.get("status") !== "active") return false;
            if (!isRecordStale(fresh.get("heartbeatAt"), options.now, options.heartbeatTimeoutMs)) {
              return false;
            }
            transaction.update(record.ref, {
              status: "finished",
              outcome: "interrupted",
              // The record stopped being fresh at this heartbeat; the notice
              // may come days later, so that time is the honest end.
              endedAt: fresh.get("heartbeatAt"),
            });
            // PRD 9.7: a stale session no longer holds the one-session slot.
            if (slotSnapshot.exists() && slotSnapshot.get("sessionId") === record.id) {
              transaction.delete(slot);
            }
            return true;
          });
          if (won) settled.push(record.id);
        } catch {
          // Another device settled it first, or the trusted clock is ahead of
          // the server by more than the rules allow. Leave it for next time.
        }
      }
      return settled;
    },

    watchSlot(listener) {
      let unsubscribe: (() => void) | null = null;
      let retryTimer: ReturnType<typeof setTimeout> | null = null;
      let cancelled = false;
      let attempt = 0;

      function scheduleRetry(): void {
        if (cancelled || retryTimer !== null) return;
        const delay = Math.min(retryDelayMs * 2 ** attempt, MAX_WATCH_RETRY_MS);
        attempt += 1;
        retryTimer = setTimeout(() => {
          retryTimer = null;
          open();
        }, delay);
      }

      function open(): void {
        if (cancelled) return;
        void context()
          .then((ctx) => {
            if (cancelled) return;
            unsubscribe = ctx.sdk.onSnapshot(
              slotPath(ctx),
              (snapshot) => {
                if (!cancelled) listener(slotOf(snapshot));
              },
              () => {
                // The listener is dead once it errors. Drop it and open a new
                // one after a backoff instead of leaving the screen blind.
                unsubscribe?.();
                unsubscribe = null;
                scheduleRetry();
              },
            );
            attempt = 0;
          })
          .catch(() => {
            // The session screen can mount while auth is still restoring, and
            // `getUserId` then has no signed-in user yet. Retry until it does
            // so the "in progress" screen still clears.
            scheduleRetry();
          });
      }

      open();
      return () => {
        cancelled = true;
        if (retryTimer !== null) {
          clearTimeout(retryTimer);
          retryTimer = null;
        }
        unsubscribe?.();
        unsubscribe = null;
      };
    },
  };
}
