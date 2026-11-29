import { describe, expect, it } from "vitest";
import type { SessionStartRecord } from "~/app/session/machine/types";
import { createFakeFirestore } from "../../../tests/support/fake-firestore";
import { createFirestoreSessionStore } from "./firestore-sessions";
import {
  SessionOutcomeConflictError,
  SessionSlotLostError,
  SessionSlotTakenError,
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

const OPTIONS = { now: 1_000_000, heartbeatTimeoutMs: 180_000 };
const SLOT = "users/alice/sessionState/current";
const RECORD = "users/alice/sessions/session-1";

const FINISHED = {
  ...START,
  outcome: "completed" as const,
  verdict: "done" as const,
  summary: "Worked through lesson 4.",
  completionSource: "buddy" as const,
  extensionsMinutes: [2],
  offTaskNudges: 1,
  idleNudges: 0,
  technicalIssue: null,
};

function setup() {
  const fake = createFakeFirestore({ now: () => OPTIONS.now });
  const store = createFirestoreSessionStore({
    sdk: fake.sdk,
    getDb: async () => fake.db,
    getUserId: () => "alice",
  });
  return { fake, store };
}

function heartbeatAt(milliseconds: number): { toMillis(): number } {
  return { toMillis: () => milliseconds };
}

describe("the Firestore session store", () => {
  it("treats a retried start as this session's own claim", async () => {
    const { fake, store } = setup();
    // The first commit lands but its response is lost, so the SDK reruns the
    // update function. It must not report the user's own session as taken.
    fake.loseNextCommit();

    await expect(store.start(START, OPTIONS)).resolves.toBeUndefined();
    expect(fake.read(RECORD)).toMatchObject({ id: "session-1", status: "active" });
    expect(fake.read(SLOT)).toMatchObject({ sessionId: "session-1" });

    // Calling it again is the same result: one record, one slot owner.
    await expect(store.start(START, OPTIONS)).resolves.toBeUndefined();
  });

  it("still refuses a fresh slot held by another session", async () => {
    const { fake, store } = setup();
    fake.seed(SLOT, { sessionId: "other", heartbeatAt: heartbeatAt(OPTIONS.now) });

    await expect(store.start(START, OPTIONS)).rejects.toBeInstanceOf(SessionSlotTakenError);
    expect(fake.read(RECORD)).toBeUndefined();
  });

  it("takes over a slot whose heartbeat is stale", async () => {
    const { fake, store } = setup();
    fake.seed(SLOT, {
      sessionId: "other",
      heartbeatAt: heartbeatAt(OPTIONS.now - OPTIONS.heartbeatTimeoutMs),
    });

    await expect(store.start(START, OPTIONS)).resolves.toBeUndefined();
    expect(fake.read(SLOT)).toMatchObject({ sessionId: "session-1" });
  });

  it("refuses to heartbeat a record after another session took the slot", async () => {
    const { fake, store } = setup();
    await store.start(START, OPTIONS);
    const before = fake.read(RECORD)?.heartbeatAt;
    // A second tab claimed it after this one went quiet.
    fake.seed(SLOT, { sessionId: "session-2", heartbeatAt: heartbeatAt(OPTIONS.now) });

    await expect(store.heartbeat("session-1")).rejects.toBeInstanceOf(SessionSlotLostError);
    expect(fake.read(RECORD)?.heartbeatAt).toBe(before);
  });

  it("refuses a heartbeat once the slot is gone", async () => {
    const { fake, store } = setup();
    await store.start(START, OPTIONS);
    fake.remove(SLOT);

    await expect(store.heartbeat("session-1")).rejects.toBeInstanceOf(SessionSlotLostError);
  });

  it("resolves a repeated finish only when it is this session's own outcome", async () => {
    const { fake, store } = setup();
    await store.start(START, OPTIONS);
    await store.finish(FINISHED);

    // The response was lost, so the machine retries the same save.
    await expect(store.finish(FINISHED)).resolves.toBeUndefined();
    expect(fake.read(RECORD)).toMatchObject({ status: "finished", outcome: "completed" });
    expect(fake.read(SLOT)).toBeUndefined();
  });

  it("surfaces a record another device settled as Interrupted", async () => {
    const { fake, store } = setup();
    await store.start(START, OPTIONS);
    // A second device noticed the stale heartbeat and settled it first.
    fake.seed(RECORD, {
      ...fake.read(RECORD),
      status: "finished",
      outcome: "interrupted",
      endedAt: heartbeatAt(OPTIONS.now),
    });

    await expect(store.finish(FINISHED)).rejects.toBeInstanceOf(SessionOutcomeConflictError);
    expect(fake.read(RECORD)).toMatchObject({ status: "finished", outcome: "interrupted" });
    expect(fake.read(RECORD)).not.toMatchObject({ verdict: "done" });
  });

  it("treats a finished record with a different verdict as a conflict", async () => {
    const { store } = setup();
    await store.start(START, OPTIONS);
    await store.finish({ ...FINISHED, verdict: "unclear" });

    await expect(store.finish(FINISHED)).rejects.toBeInstanceOf(SessionOutcomeConflictError);
  });

  it("watches the slot as it is claimed and released", async () => {
    const { store } = setup();
    const seen: Array<{ sessionId?: unknown } | null> = [];
    const stop = store.watchSlot((slot) => seen.push(slot));
    for (let index = 0; index < 4; index += 1) await Promise.resolve();

    await store.start(START, OPTIONS);
    expect(seen.at(-1)).toMatchObject({ sessionId: "session-1" });

    await store.finish(FINISHED);
    expect(seen.at(-1)).toBeNull();

    stop();
    const count = seen.length;
    await store.start(START, OPTIONS);
    expect(seen).toHaveLength(count);
  });

  it("interrupts stale active records and leaves fresh ones alone", async () => {
    const { fake, store } = setup();
    await store.start(START, OPTIONS);
    const heartbeat = heartbeatAt(OPTIONS.now - OPTIONS.heartbeatTimeoutMs);
    fake.seed(RECORD, { ...fake.read(RECORD), heartbeatAt: heartbeat });

    await expect(store.settleStale(OPTIONS)).resolves.toEqual(["session-1"]);
    expect(fake.read(RECORD)).toMatchObject({
      status: "finished",
      outcome: "interrupted",
      endedAt: heartbeat,
    });
    expect(fake.read(SLOT)).toBeUndefined();

    fake.seed("users/alice/sessions/session-2", {
      id: "session-2",
      status: "active",
      heartbeatAt: heartbeatAt(OPTIONS.now),
    });
    await expect(store.settleStale(OPTIONS)).resolves.toEqual([]);
    expect(fake.read("users/alice/sessions/session-2")).toMatchObject({ status: "active" });
  });
});
