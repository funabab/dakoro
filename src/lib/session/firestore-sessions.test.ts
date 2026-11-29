import { describe, expect, it } from "vitest";
import type { SessionStartRecord } from "~/app/session/machine/types";
import { createFakeFirestore } from "../../../tests/support/fake-firestore";
import { createFirestoreSessionStore } from "./firestore-sessions";
import { SessionSlotLostError, SessionSlotTakenError } from "./persistence";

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
});
