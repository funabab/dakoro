import { readFileSync } from "node:fs";
import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, type Firestore, getDoc, setDoc } from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { SessionRecord, SessionStartRecord } from "~/features/session/machine/types";
import { createFirestoreSessionStore } from "~/lib/session/firestore-sessions";
import type { SlotSnapshot } from "~/lib/session/persistence";
import { SessionOutcomeConflictError, SessionSlotLostError } from "~/lib/session/persistence";

let testEnv: RulesTestEnvironment;

const [emulatorHost, emulatorPort] = (
  process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080"
).split(":");
let db: Firestore;

const OPTIONS = { now: Date.now(), heartbeatTimeoutMs: 180_000 };
const SLOT = "users/alice/sessionState/current";
const RECORD = "users/alice/sessions/s1";

const START: SessionStartRecord = {
  id: "s1",
  goal: "finish lesson 4",
  keyNames: ["lesson 4"],
  place: "on-screen",
  mode: "focused",
  durationMinutes: 25,
  routineOccurrenceId: null,
  planGiven: true,
};

const FINISHED: SessionRecord = {
  ...START,
  outcome: "completed",
  verdict: "done",
  summary: "Worked through lesson 4.",
  completionSource: "buddy",
  extensionsMinutes: [2],
  workedMinutes: 0,
  offTaskNudges: 1,
  idleNudges: 0,
  technicalIssue: null,
};

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: process.env.GCLOUD_PROJECT || "demo-dakoro",
    firestore: {
      rules: readFileSync("firestore.rules", "utf8"),
      host: emulatorHost,
      port: Number(emulatorPort),
    },
  });
  db = testEnv.authenticatedContext("alice").firestore() as unknown as Firestore;
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

afterAll(async () => {
  await testEnv.cleanup();
});

function storeFor() {
  return createFirestoreSessionStore({
    getDb: async () => db,
    getUserId: () => "alice",
  });
}

async function adminSet(path: string, data: Record<string, unknown>): Promise<void> {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), path), data, { merge: true });
  });
}

async function makeStale(path: string, field: string): Promise<void> {
  const old = new Date(Date.now() - 4 * 60 * 1000);
  await adminSet(path, { [field]: old });
}

async function waitFor(check: () => boolean): Promise<void> {
  const deadline = Date.now() + 5_000;
  while (!check()) {
    if (Date.now() > deadline) throw new Error("The condition did not become true.");
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

describe("the Firestore session store against the emulator", () => {
  it("claims the slot and creates the record in one transaction", async () => {
    const store = storeFor();
    await store.start(START, OPTIONS);

    const slot = await getDoc(doc(db, SLOT));
    expect(slot.data()).toMatchObject({ sessionId: "s1" });
    const record = await getDoc(doc(db, RECORD));
    expect(record.data()).toMatchObject({
      id: "s1",
      goal: "finish lesson 4",
      status: "active",
    });
    expect(record.data()).not.toHaveProperty("plan");
  });

  it("lets the SDK's retried start resolve as this session's own claim", async () => {
    const store = storeFor();
    // The transaction's update function runs again whenever a commit's
    // response is lost; calling start twice is that same second attempt.
    await expect(store.start(START, OPTIONS)).resolves.toBeUndefined();
    await expect(store.start(START, OPTIONS)).resolves.toBeUndefined();

    const record = await getDoc(doc(db, RECORD));
    expect(record.data()).toMatchObject({ status: "active" });
  });

  it("refuses the old session's heartbeat after a takeover", async () => {
    const store = storeFor();
    await store.start(START, OPTIONS);
    const before = (await getDoc(doc(db, RECORD))).data()?.heartbeatAt;

    await makeStale(SLOT, "heartbeatAt");
    await store.start({ ...START, id: "s2" }, OPTIONS);

    await expect(store.heartbeat("s1")).rejects.toBeInstanceOf(SessionSlotLostError);
    const after = (await getDoc(doc(db, RECORD))).data()?.heartbeatAt;
    expect(after.isEqual(before)).toBe(true);
  });

  it("surfaces a record another device settled as Interrupted", async () => {
    const store = storeFor();
    await store.start(START, OPTIONS);
    await makeStale(RECORD, "heartbeatAt");
    const heartbeat = (await getDoc(doc(db, RECORD))).data()?.heartbeatAt;

    await expect(store.settleStale(OPTIONS)).resolves.toEqual(["s1"]);
    const settled = await getDoc(doc(db, RECORD));
    expect(settled.data()).toMatchObject({ status: "finished", outcome: "interrupted" });
    // PRD 9.7: the end is the last heartbeat, and the slot is freed.
    expect(settled.data()?.endedAt.isEqual(heartbeat)).toBe(true);
    expect((await getDoc(doc(db, SLOT))).exists()).toBe(false);

    await expect(store.finish(FINISHED)).rejects.toBeInstanceOf(SessionOutcomeConflictError);
    expect((await getDoc(doc(db, RECORD))).data()).toMatchObject({
      status: "finished",
      outcome: "interrupted",
    });
  });

  it("ends the running session from another tab: Interrupted, and the slot is free", async () => {
    // The tab that runs the session, and the dashboard in another tab.
    await storeFor().start(START, OPTIONS);
    const dashboard = storeFor();

    await expect(dashboard.endRunning({ now: Date.now() })).resolves.toBe(true);

    const record = await getDoc(doc(db, RECORD));
    expect(record.data()).toMatchObject({
      status: "finished",
      outcome: "interrupted",
      verdict: null,
      workedMinutes: 0,
    });
    expect((await getDoc(doc(db, SLOT))).exists()).toBe(false);
    // The session's own tab then saves the same outcome without a conflict.
    await expect(
      storeFor().finish({
        ...FINISHED,
        outcome: "interrupted",
        verdict: null,
        summary: null,
        completionSource: null,
      }),
    ).resolves.toBeUndefined();
    // And the next session can start straight away.
    await expect(storeFor().start({ ...START, id: "s2" }, OPTIONS)).resolves.toBeUndefined();
  });

  it("has nothing to end when no session is running", async () => {
    await expect(storeFor().endRunning({ now: Date.now() })).resolves.toBe(false);
  });

  it("settles only a stale active record", async () => {
    const store = storeFor();
    await store.start(START, OPTIONS);

    await expect(store.settleStale(OPTIONS)).resolves.toEqual([]);
    expect((await getDoc(doc(db, RECORD))).data()).toMatchObject({ status: "active" });

    await adminSet(RECORD, { heartbeatAt: new Date(Date.now() - 4 * 60 * 1000) });
    await expect(store.settleStale(OPTIONS)).resolves.toEqual(["s1"]);
  });

  it("watches the slot through claim and release", async () => {
    const store = storeFor();
    const seen: Array<SlotSnapshot | null> = [];
    const stop = store.watchSlot((slot) => seen.push(slot));
    try {
      await waitFor(() => seen.length > 0);
      expect(seen.at(-1)).toBeNull();

      await store.start(START, OPTIONS);
      await waitFor(() => seen.at(-1)?.sessionId === "s1");

      await store.finish(FINISHED);
      await waitFor(() => seen.at(-1) === null);
    } finally {
      stop();
    }
  }, 15_000);
});
