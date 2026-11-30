import { describe, expect, it, vi } from "vitest";
import type { SessionRecord, SessionStartRecord } from "~/features/session/machine/types";
import { sessionFinishData, sessionStartData } from "./firestore-sessions";
import {
  createSessionPersistence,
  isRecordStale,
  isSlotFree,
  type SessionRecordStore,
  SessionSlotTakenError,
  type SessionStartOptions,
  type SlotSnapshot,
} from "./persistence";

const START: SessionStartRecord = {
  id: "session-1",
  goal: "finish lesson 4",
  keyNames: ["lesson 4"],
  place: "on-screen",
  mode: "focused",
  durationMinutes: 25,
  routineOccurrenceId: null,
  planGiven: true,
};

const RECORD: SessionRecord = {
  ...START,
  outcome: "completed",
  verdict: "done",
  summary: "Worked through lesson 4.",
  completionSource: "buddy",
  extensionsMinutes: [2],
  workedMinutes: 25,
  offTaskNudges: 1,
  idleNudges: 0,
  technicalIssue: null,
};

const TIMEOUT = 180_000;

class FakeStore implements SessionRecordStore {
  startOptions: SessionStartOptions | null = null;
  heartbeatIds: string[] = [];
  finishes: SessionRecord[] = [];
  settleOptions: SessionStartOptions | null = null;
  stale: string[] = ["stale-1"];
  failStart: Error | null = null;
  subscribes = 0;
  unsubscribes = 0;
  private slotListener: ((slot: SlotSnapshot | null) => void) | null = null;

  async start(_record: SessionStartRecord, options: SessionStartOptions) {
    this.startOptions = options;
    if (this.failStart) throw this.failStart;
  }
  async heartbeat(sessionId: string) {
    this.heartbeatIds.push(sessionId);
  }
  async finish(record: SessionRecord) {
    this.finishes.push(record);
  }
  async settleStale(options: SessionStartOptions) {
    this.settleOptions = options;
    return this.stale;
  }
  watchSlot(listener: (slot: SlotSnapshot | null) => void) {
    this.subscribes += 1;
    this.slotListener = listener;
    return () => {
      this.unsubscribes += 1;
      this.slotListener = null;
    };
  }
  emitSlot(slot: SlotSnapshot | null) {
    this.slotListener?.(slot);
  }
}

describe("the session persistence wrapper", () => {
  it("passes trusted time and the timeout on start and settle", async () => {
    const store = new FakeStore();
    const persistence = createSessionPersistence({
      store,
      now: () => 1_000_000,
      heartbeatTimeoutMs: TIMEOUT,
    });

    await persistence.start(START);
    expect(store.startOptions).toEqual({ now: 1_000_000, heartbeatTimeoutMs: TIMEOUT });
    expect(persistence.activeId()).toBe("session-1");

    await persistence.heartbeat();
    expect(store.heartbeatIds).toEqual(["session-1"]);

    await expect(persistence.settleStale()).resolves.toEqual(["stale-1"]);
    expect(store.settleOptions).toEqual({ now: 1_000_000, heartbeatTimeoutMs: TIMEOUT });

    await persistence.finish(RECORD);
    expect(store.finishes).toEqual([RECORD]);
    expect(persistence.activeId()).toBeNull();
    await persistence.heartbeat();
    expect(store.heartbeatIds).toEqual(["session-1"]);
  });

  it("keeps the active session when a save fails, so Retry can finish it", async () => {
    const store = new FakeStore();
    const persistence = createSessionPersistence({
      store,
      now: () => 1_000_000,
      heartbeatTimeoutMs: TIMEOUT,
    });
    await persistence.start(START);

    store.finish = async () => {
      throw Object.assign(new Error("permission denied"), { code: "permission-denied" });
    };
    await expect(persistence.finish(RECORD)).rejects.toThrow("permission denied");
    expect(persistence.activeId()).toBe("session-1");
  });

  it("releases a claim that lands after the machine gave up on it", async () => {
    const store = new FakeStore();
    let resolveStart!: () => void;
    const pendingStart = new Promise<void>((resolve) => {
      resolveStart = resolve;
    });
    store.start = () => pendingStart;
    const persistence = createSessionPersistence({
      store,
      now: () => 1_000_000,
      heartbeatTimeoutMs: TIMEOUT,
    });

    const starting = persistence.start(START);
    // The machine's callTimeout fires while the transaction is in flight.
    persistence.abandon("session-1");
    resolveStart();
    await starting;

    expect(persistence.activeId()).toBeNull();
    expect(store.finishes).toEqual([
      {
        ...START,
        outcome: "interrupted",
        verdict: null,
        summary: null,
        completionSource: null,
        extensionsMinutes: [],
        workedMinutes: 0,
        offTaskNudges: 0,
        idleNudges: 0,
        technicalIssue: null,
      },
    ]);
    await persistence.heartbeat();
    expect(store.heartbeatIds).toEqual([]);
  });

  it("releases a claim that resolved just before the timeout was handled", async () => {
    const store = new FakeStore();
    const persistence = createSessionPersistence({
      store,
      now: () => 1_000_000,
      heartbeatTimeoutMs: TIMEOUT,
    });
    await persistence.start(START);
    expect(persistence.activeId()).toBe("session-1");

    // The machine timed out while the resolved done event was still queued.
    persistence.abandon("session-1");
    await Promise.resolve();
    await Promise.resolve();

    expect(persistence.activeId()).toBeNull();
    expect(store.finishes).toHaveLength(1);
    expect(store.finishes[0]?.outcome).toBe("interrupted");
  });

  it("reports a lost slot race as a taken slot", async () => {
    const store = new FakeStore();
    store.failStart = new SessionSlotTakenError();
    const persistence = createSessionPersistence({
      store,
      now: () => 1_000_000,
      heartbeatTimeoutMs: TIMEOUT,
    });
    await expect(persistence.start(START)).rejects.toMatchObject({ code: "slot-taken" });
    expect(persistence.activeId()).toBeNull();
  });

  it("reports another session's slot, then this tab's own claim", async () => {
    const store = new FakeStore();
    const persistence = createSessionPersistence({
      store,
      now: () => 1_000_000,
      heartbeatTimeoutMs: TIMEOUT,
    });
    const seen: boolean[] = [];
    persistence.watchSlot((active) => seen.push(active));

    store.emitSlot({ sessionId: "other", heartbeatAt: { toMillis: () => 1_000_000 } });
    expect(seen.at(-1)).toBe(true);

    await persistence.start(START);
    store.emitSlot({ sessionId: "session-1", heartbeatAt: { toMillis: () => 1_000_000 } });
    expect(seen.at(-1)).toBe(false);

    store.emitSlot(null);
    expect(seen.at(-1)).toBe(false);
  });

  it("tells a running session at once when its slot is taken away", async () => {
    const store = new FakeStore();
    const persistence = createSessionPersistence({
      store,
      now: () => 1_000_000,
      heartbeatTimeoutMs: TIMEOUT,
    });
    const lost = vi.fn();
    persistence.watchOwnSlot?.(lost);

    // Nothing is running yet: an empty slot is nobody's loss.
    store.emitSlot(null);
    await persistence.start(START);
    store.emitSlot({ sessionId: "session-1", heartbeatAt: { toMillis: () => 1_000_000 } });
    expect(lost).not.toHaveBeenCalled();

    // The dashboard in another tab ended the session.
    store.emitSlot(null);
    expect(lost).toHaveBeenCalledOnce();
  });

  it("does not take this tab's own finish for a lost slot", async () => {
    const store = new FakeStore();
    const persistence = createSessionPersistence({
      store,
      now: () => 1_000_000,
      heartbeatTimeoutMs: TIMEOUT,
    });
    const lost = vi.fn();
    persistence.watchOwnSlot?.(lost);
    await persistence.start(START);
    // The slot's deletion can be seen before the finish call returns.
    store.finish = async (record) => {
      store.finishes.push(record);
      store.emitSlot(null);
    };

    await persistence.finish(RECORD);
    store.emitSlot(null);

    expect(lost).not.toHaveBeenCalled();
  });

  it("does not count a stale slot as another active session", async () => {
    const store = new FakeStore();
    const persistence = createSessionPersistence({
      store,
      now: () => 1_000_000,
      heartbeatTimeoutMs: TIMEOUT,
    });
    const seen: boolean[] = [];
    persistence.watchSlot((active) => seen.push(active));

    store.emitSlot({ sessionId: "other", heartbeatAt: { toMillis: () => 1_000_000 - TIMEOUT } });
    expect(seen.at(-1)).toBe(false);
  });

  it("unsubscribes from the store and clears the stale timer on dispose", () => {
    vi.useFakeTimers();
    try {
      let nowMs = 1_000_000;
      const store = new FakeStore();
      const persistence = createSessionPersistence({
        store,
        now: () => nowMs,
        heartbeatTimeoutMs: TIMEOUT,
      });
      const seen: boolean[] = [];
      persistence.watchSlot((active) => seen.push(active));
      store.emitSlot({ sessionId: "other", heartbeatAt: { toMillis: () => nowMs } });
      expect(seen).toEqual([true]);
      expect(store.subscribes).toBe(1);
      expect(vi.getTimerCount()).toBe(1);

      persistence.dispose();
      expect(store.unsubscribes).toBe(1);
      expect(vi.getTimerCount()).toBe(0);

      // Neither a late snapshot nor the old stale deadline reaches anyone.
      nowMs += TIMEOUT;
      vi.advanceTimersByTime(TIMEOUT);
      store.emitSlot(null);
      expect(seen).toEqual([true]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("flips a watched slot to free when its heartbeat goes stale", () => {
    vi.useFakeTimers();
    try {
      let nowMs = 1_000_000;
      const store = new FakeStore();
      const persistence = createSessionPersistence({
        store,
        now: () => nowMs,
        heartbeatTimeoutMs: TIMEOUT,
      });
      const seen: boolean[] = [];
      persistence.watchSlot((active) => seen.push(active));

      const heartbeat = nowMs;
      store.emitSlot({ sessionId: "other", heartbeatAt: { toMillis: () => heartbeat } });
      expect(seen).toEqual([true]);

      nowMs += TIMEOUT;
      vi.advanceTimersByTime(TIMEOUT);
      expect(seen).toEqual([true, false]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("slot freshness", () => {
  const heartbeat = (millis: number) => ({ toMillis: () => millis });

  it("treats no slot and a slot without a session id as free", () => {
    expect(isSlotFree(null, 0, TIMEOUT)).toBe(true);
    expect(isSlotFree({ sessionId: 42 }, 0, TIMEOUT)).toBe(true);
  });

  it("takes over only a heartbeat older than the timeout", () => {
    const slot = { sessionId: "other", heartbeatAt: heartbeat(1_000_000) };
    expect(isSlotFree(slot, 1_000_000 + TIMEOUT - 1, TIMEOUT)).toBe(false);
    expect(isSlotFree(slot, 1_000_000 + TIMEOUT, TIMEOUT)).toBe(true);
  });

  it("treats a slot with no heartbeat yet as taken", () => {
    expect(isSlotFree({ sessionId: "other", heartbeatAt: null }, 2_000_000, TIMEOUT)).toBe(false);
    expect(isSlotFree({ sessionId: "other" }, 2_000_000, TIMEOUT)).toBe(false);
    expect(isRecordStale(null, 2_000_000, TIMEOUT)).toBe(false);
    expect(isRecordStale(heartbeat(1_000_000), 1_000_000 + TIMEOUT, TIMEOUT)).toBe(true);
  });
});

describe("what a session record stores", () => {
  it("starts with the setup and no server times of its own", () => {
    expect(sessionStartData(START)).toEqual({
      id: "session-1",
      goal: "finish lesson 4",
      keyNames: ["lesson 4"],
      place: "on-screen",
      mode: "focused",
      durationMinutes: 25,
      routineOccurrenceId: null,
      planGiven: true,
      status: "active",
    });
  });

  it("finishes with the outcome and never the log, plan or answer", () => {
    const data = sessionFinishData(RECORD);
    expect(data).toEqual({
      status: "finished",
      outcome: "completed",
      verdict: "done",
      summary: "Worked through lesson 4.",
      completionSource: "buddy",
      extensionsMinutes: [2],
      workedMinutes: 25,
      offTaskNudges: 1,
      idleNudges: 0,
      technicalIssue: null,
    });
    expect(Object.keys(data)).not.toContain("plan");
    expect(Object.keys(data)).not.toContain("log");
    expect(Object.keys(data)).not.toContain("whatGotInTheWay");
    expect(Object.keys(data)).not.toContain("screenshots");
  });
});
