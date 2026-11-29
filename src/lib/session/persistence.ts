import type { SessionRecord, SessionStartRecord } from "~/app/session/machine/types";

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
}

export interface SessionPersistence {
  start(record: SessionStartRecord): Promise<void>;
  heartbeat(): Promise<void>;
  finish(record: SessionRecord): Promise<void>;
  settleStale(): Promise<string[]>;
  /** The session this tab is writing, if any. */
  activeId(): string | null;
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

function timestampMillis(value: unknown): number | null {
  if (typeof value !== "object" || value === null) return null;
  const toMillis = (value as { toMillis?: unknown }).toMillis;
  return typeof toMillis === "function" ? (toMillis as () => number).call(value) : null;
}

/**
 * True when a new session may take the slot: no slot yet, a released slot
 * (`sessionId` empty), or a heartbeat older than the timeout. A slot whose
 * heartbeat is a pending local write has no timestamp yet, so it is treated as
 * taken; the rules make the same call with `request.time`.
 */
export function isSlotFree(
  slot: SlotSnapshot | null,
  now: number,
  heartbeatTimeoutMs: number,
): boolean {
  if (!slot) return true;
  if (typeof slot.sessionId !== "string" || slot.sessionId.length === 0) return true;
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
  /** `createTrustedClock().now`, or the device clock in tests. */
  now?: () => number;
  /** Must match `VITE_HEARTBEAT_TIMEOUT_SECONDS` and `firestore.rules`. */
  heartbeatTimeoutMs: number;
}

export function createSessionPersistence(options: SessionPersistenceOptions): SessionPersistence {
  const now = options.now ?? (() => Date.now());
  let currentId: string | null = null;

  return {
    async start(record) {
      await options.store.start(record, {
        now: now(),
        heartbeatTimeoutMs: options.heartbeatTimeoutMs,
      });
      currentId = record.id;
    },
    heartbeat() {
      const id = currentId;
      if (id === null) return Promise.resolve();
      return options.store.heartbeat(id);
    },
    async finish(record) {
      await options.store.finish(record);
      currentId = null;
    },
    settleStale() {
      return options.store.settleStale({
        now: now(),
        heartbeatTimeoutMs: options.heartbeatTimeoutMs,
      });
    },
    activeId: () => currentId,
  };
}
