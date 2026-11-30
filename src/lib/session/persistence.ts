import type { SessionRecord, SessionStartRecord } from "~/features/session/machine/types";

/**
 * Session records in Firestore (PRD 9.7, TECH-STACK 5.1, 8.1). The machine
 * calls `start`, `heartbeat` and `finish`; a screen also calls `settleStale`
 * when it opens the dashboard, so a tab that crashed stops holding the
 * one-session slot.
 *
 * The wrapper's clock is only for deciding whether a slot or a heartbeat looks
 * stale. Every stored time comes from Firestore's `serverTimestamp()`, and the
 * rules refuse any write where it isn't exactly `request.time`, so a wrong
 * device clock cannot change a record.
 */

export interface SessionStartOptions {
  /** The trusted clock's now, in milliseconds. */
  readonly now: number;
  readonly heartbeatTimeoutMs: number;
}

export interface SessionRecordStore {
  /** Atomically claims the slot and creates the record. */
  start(record: SessionStartRecord, options: SessionStartOptions): Promise<void>;
  heartbeat(sessionId: string): Promise<void>;
  finish(record: SessionRecord): Promise<void>;
  /** Marks stale active records Interrupted and returns the ids it settled. */
  settleStale(options: SessionStartOptions): Promise<string[]>;
  /** Watches `sessionState/current`; the listener gets null once it is gone. */
  watchSlot(listener: (slot: SlotSnapshot | null) => void): () => void;
}

export interface SessionPersistence {
  start(record: SessionStartRecord): Promise<void>;
  heartbeat(): Promise<void>;
  finish(record: SessionRecord): Promise<void>;
  settleStale(): Promise<string[]>;
  /** The session this tab is writing, if any. */
  activeId(): string | null;
  /**
   * Fires when another session's hold on the slot starts or ends, so setup and
   * the "in progress" screen can leave or enter (PRD 9.7). A slot this tab owns
   * and a stale slot both count as no other session.
   */
  watchSlot(listener: (anotherSessionActive: boolean) => void): () => void;
  /**
   * Fires once when the slot this tab holds is taken away while its session
   * runs: the session was ended from the dashboard in another tab, or
   * another session took a stale slot over. The session ends here at once
   * instead of at its next heartbeat (owner, 2026-11-30). Optional so a test
   * double needs no change.
   */
  watchOwnSlot?(listener: () => void): () => void;
  /**
   * Drops a start the machine gave up on (its claim timed out). If the store's
   * transaction lands later, the record is saved as Interrupted and the slot is
   * released, so the discarded claim cannot block the next start.
   */
  abandon(sessionId: string): void;
  /**
   * Stops watching the slot and clears the stale timer, so a disposed screen
   * leaves no live Firestore listener or pending timeout behind.
   */
  dispose(): void;
}

/** A slot or heartbeat read, before its timestamp is interpreted. */
export interface SlotSnapshot {
  readonly sessionId?: unknown;
  readonly heartbeatAt?: unknown;
}

export class SessionSlotTakenError extends Error {
  readonly code = "slot-taken";

  constructor(message = "Another session is already in progress.") {
    super(message);
    this.name = "SessionSlotTakenError";
  }
}

/**
 * The record is already finished with a different outcome, usually because
 * another device settled it as Interrupted while this one was offline. The
 * real result must not be silently dropped.
 */
export class SessionOutcomeConflictError extends Error {
  readonly code = "outcome-conflict";

  constructor(stored: unknown) {
    super(`This session was already saved as ${String(stored)} on another device.`);
    this.name = "SessionOutcomeConflictError";
  }
}

/**
 * The slot moved to another session (a stale takeover or another tab). The
 * record must not stay fresh, and the machine ends this session as Interrupted
 * (PRD 9.7).
 */
export class SessionSlotLostError extends Error {
  readonly code = "slot-lost";

  constructor(message = "Another session took over this one.") {
    super(message);
    this.name = "SessionSlotLostError";
  }
}

export function timestampMillis(value: unknown): number | null {
  if (typeof value !== "object" || value === null) return null;
  const toMillis = (value as { toMillis?: unknown }).toMillis;
  return typeof toMillis === "function" ? (toMillis as () => number).call(value) : null;
}

/**
 * True when a new session may take the slot: no slot yet, a slot without a
 * session id, or a heartbeat older than the timeout. A slot whose heartbeat is
 * a pending local write has no timestamp yet, so it is treated as taken; the
 * rules make the same call with `request.time`.
 */
export function isSlotFree(
  slot: SlotSnapshot | null,
  now: number,
  heartbeatTimeoutMs: number,
): boolean {
  if (!slot) return true;
  if (typeof slot.sessionId !== "string") return true;
  const heartbeat = timestampMillis(slot.heartbeatAt);
  if (heartbeat === null) return false;
  return now - heartbeat >= heartbeatTimeoutMs;
}

/** The same test for a session record's heartbeat. */
export function isRecordStale(
  heartbeatAt: unknown,
  now: number,
  heartbeatTimeoutMs: number,
): boolean {
  const heartbeat = timestampMillis(heartbeatAt);
  return heartbeat !== null && now - heartbeat >= heartbeatTimeoutMs;
}

export interface SessionPersistenceOptions {
  store: SessionRecordStore;
  /** `createTrustedClock().now`. Required so the device clock is never used unknowingly. */
  now: () => number;
  /** Must match `VITE_HEARTBEAT_TIMEOUT_SECONDS` and `firestore.rules`. */
  heartbeatTimeoutMs: number;
}

export function createSessionPersistence(options: SessionPersistenceOptions): SessionPersistence {
  const now = options.now;
  let currentId: string | null = null;
  let currentStart: SessionStartRecord | null = null;
  const slotListeners = new Set<(anotherSessionActive: boolean) => void>();
  const ownSlotListeners = new Set<() => void>();
  // This tab's own finish deletes the slot; that is not a loss.
  let finishing = false;
  let latestSlot: SlotSnapshot | null = null;
  let hasSlotSnapshot = false;
  let staleTimer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;
  const abandoned = new Set<string>();

  function stopStaleTimer(): void {
    if (staleTimer === null) return;
    clearTimeout(staleTimer);
    staleTimer = null;
  }

  function slotState(): { active: boolean; staleIn: number | null } {
    const slot = latestSlot;
    if (!slot || typeof slot.sessionId !== "string" || slot.sessionId === currentId) {
      return { active: false, staleIn: null };
    }
    const nowMs = now();
    if (isSlotFree(slot, nowMs, options.heartbeatTimeoutMs)) {
      return { active: false, staleIn: null };
    }
    const heartbeat = timestampMillis(slot.heartbeatAt);
    return {
      active: true,
      staleIn:
        heartbeat === null ? null : Math.max(0, heartbeat + options.heartbeatTimeoutMs - nowMs),
    };
  }

  function notifySlot(): void {
    stopStaleTimer();
    if (!hasSlotSnapshot || disposed) return;
    const { active, staleIn } = slotState();
    for (const listener of slotListeners) listener(active);
    // A stale slot frees the next start. No further snapshot may arrive, so
    // the watcher flips to false when that heartbeat crosses the timeout.
    if (active && staleIn !== null) {
      staleTimer = setTimeout(() => {
        staleTimer = null;
        notifySlot();
      }, staleIn);
    }
  }

  const unsubscribe = options.store.watchSlot((slot) => {
    if (disposed) return;
    latestSlot = slot;
    hasSlotSnapshot = true;
    // The slot this tab's session holds is gone, or names another session,
    // and this tab did not let go of it: the session was ended elsewhere.
    if (currentId !== null && !finishing && slot?.sessionId !== currentId) {
      for (const listener of ownSlotListeners) listener();
    }
    notifySlot();
  });

  /**
   * The machine discarded this start, but the store's transaction may still
   * land. Save it as Interrupted and release the slot instead of leaving an
   * active record that blocks the next start for three minutes (PRD 9.7).
   */
  async function release(record: SessionStartRecord): Promise<void> {
    try {
      await options.store.finish({
        ...record,
        outcome: "interrupted",
        verdict: null,
        summary: null,
        completionSource: null,
        extensionsMinutes: [],
        workedMinutes: 0,
        offTaskNudges: 0,
        idleNudges: 0,
        technicalIssue: null,
      });
    } catch {
      // Best effort: the next settleStale marks the record Interrupted.
    }
  }

  return {
    async start(record) {
      await options.store.start(record, {
        now: now(),
        heartbeatTimeoutMs: options.heartbeatTimeoutMs,
      });
      if (disposed || abandoned.delete(record.id)) {
        await release(record);
        return;
      }
      currentId = record.id;
      currentStart = record;
      notifySlot();
    },
    heartbeat() {
      const id = currentId;
      if (id === null) return Promise.resolve();
      return options.store.heartbeat(id);
    },
    async finish(record) {
      finishing = true;
      try {
        await options.store.finish(record);
      } finally {
        finishing = false;
      }
      currentId = null;
      currentStart = null;
      notifySlot();
    },
    settleStale() {
      return options.store.settleStale({
        now: now(),
        heartbeatTimeoutMs: options.heartbeatTimeoutMs,
      });
    },
    activeId: () => currentId,
    abandon(sessionId) {
      abandoned.add(sessionId);
      // The claim may have resolved just before the machine's timeout was
      // processed. Release it now instead of keeping an orphan slot.
      if (currentId !== sessionId || currentStart === null) return;
      const record = currentStart;
      currentId = null;
      currentStart = null;
      notifySlot();
      void release(record);
    },
    watchOwnSlot(listener) {
      if (disposed) return () => undefined;
      ownSlotListeners.add(listener);
      return () => {
        ownSlotListeners.delete(listener);
      };
    },
    watchSlot(listener) {
      if (disposed) return () => undefined;
      slotListeners.add(listener);
      if (hasSlotSnapshot) {
        const { active } = slotState();
        listener(active);
      }
      return () => {
        slotListeners.delete(listener);
      };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      stopStaleTimer();
      slotListeners.clear();
      ownSlotListeners.clear();
      latestSlot = null;
      hasSlotSnapshot = false;
      unsubscribe();
    },
  };
}
