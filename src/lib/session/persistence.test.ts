import { describe, expect, it } from "vitest";
import type { SessionRecord, SessionStartRecord } from "~/app/session/machine/types";
import { sessionFinishData, sessionStartData } from "./firestore-sessions";
import {
  createSessionPersistence,
  isRecordStale,
  isSlotFree,
  type SessionRecordStore,
  SessionSlotTakenError,
  type SessionStartOptions,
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
    const persistence = createSessionPersistence({ store, heartbeatTimeoutMs: TIMEOUT });
    await persistence.start(START);

    store.finish = async () => {
      throw Object.assign(new Error("permission denied"), { code: "permission-denied" });
    };
    await expect(persistence.finish(RECORD)).rejects.toThrow("permission denied");
    expect(persistence.activeId()).toBe("session-1");
  });

  it("reports a lost slot race as a taken slot", async () => {
    const store = new FakeStore();
    store.failStart = new SessionSlotTakenError();
    const persistence = createSessionPersistence({ store, heartbeatTimeoutMs: TIMEOUT });
    await expect(persistence.start(START)).rejects.toMatchObject({ code: "slot-taken" });
    expect(persistence.activeId()).toBeNull();
  });
});

describe("slot freshness", () => {
  const heartbeat = (millis: number) => ({ toMillis: () => millis });

  it("treats no slot and a released slot as free", () => {
    expect(isSlotFree(null, 0, TIMEOUT)).toBe(true);
    expect(isSlotFree({ sessionId: "" }, 0, TIMEOUT)).toBe(true);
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
