import { readFileSync } from "node:fs";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

let testEnv: RulesTestEnvironment;

const [emulatorHost, emulatorPort] = (
  process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080"
).split(":");

type RulesDb = ReturnType<ReturnType<RulesTestEnvironment["authenticatedContext"]>["firestore"]>;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: process.env.GCLOUD_PROJECT || "demo-dakoro",
    firestore: {
      rules: readFileSync("firestore.rules", "utf8"),
      host: emulatorHost,
      port: Number(emulatorPort),
    },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

afterAll(async () => {
  // Setup can fail, for example when the emulator is not ready yet; do not
  // turn that failure into a second, misleading one here.
  if (testEnv) await testEnv.cleanup();
});

const SLOT = "users/alice/sessionState/current";

const START = {
  goal: "finish lesson 4",
  keyNames: ["lesson 4"],
  place: "on-screen",
  mode: "focused",
  durationMinutes: 25,
  routineOccurrenceId: null,
  planGiven: true,
  status: "active",
  startedAt: serverTimestamp(),
  heartbeatAt: serverTimestamp(),
};

const FINISH = {
  status: "finished",
  outcome: "completed",
  verdict: "done",
  summary: "Worked through lesson 4.",
  completionSource: "buddy",
  extensionsMinutes: [2],
  workedMinutes: 0,
  offTaskNudges: 1,
  idleNudges: 0,
  technicalIssue: null,
  endedAt: serverTimestamp(),
};

async function start(
  db: RulesDb,
  options: {
    readonly id?: string;
    readonly userId?: string;
    readonly session?: Record<string, unknown>;
    readonly slotId?: string | null;
  } = {},
) {
  const id = options.id ?? "s1";
  const userId = options.userId ?? "alice";
  const batch = writeBatch(db);
  batch.set(doc(db, `users/${userId}/sessions/${id}`), {
    ...START,
    ...options.session,
    id,
  });
  const slotId = options.slotId === undefined ? id : options.slotId;
  if (slotId !== null) {
    batch.set(doc(db, `users/${userId}/sessionState/current`), {
      sessionId: slotId,
      heartbeatAt: serverTimestamp(),
    });
  }
  return batch.commit();
}

async function finish(
  db: RulesDb,
  session: Record<string, unknown> = {},
  options: { readonly id?: string; readonly deleteSlot?: boolean } = {},
) {
  const id = options.id ?? "s1";
  const batch = writeBatch(db);
  batch.update(doc(db, `users/alice/sessions/${id}`), { ...FINISH, ...session });
  if (options.deleteSlot ?? true) batch.delete(doc(db, SLOT));
  return batch.commit();
}

async function makeStale(path: string, field: string): Promise<void> {
  const old = new Date(Date.now() - 4 * 60 * 1000);
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), path), { [field]: old }, { merge: true });
  });
}

describe("session records", () => {
  it("creates the record and claims the slot in one write", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    await assertSucceeds(start(db));

    const stored = await getDoc(doc(db, "users/alice/sessions/s1"));
    expect(stored.data()).toMatchObject({
      id: "s1",
      goal: "finish lesson 4",
      status: "active",
      place: "on-screen",
      mode: "focused",
    });
    expect(stored.data()).not.toHaveProperty("plan");
    expect(stored.data()).not.toHaveProperty("log");
  });

  it("refuses a second claim while the slot's heartbeat is fresh", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    await start(db, { id: "s1" });
    await assertFails(start(db, { id: "s2" }));
  });

  it("takes over a slot whose heartbeat is stale", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    await start(db, { id: "s1" });
    await makeStale(SLOT, "heartbeatAt");

    await assertSucceeds(start(db, { id: "s2" }));
    await assertSucceeds(getDoc(doc(db, "users/alice/sessionState/current")));
  });

  it("requires the slot claim in the same write", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    await assertFails(setDoc(doc(db, "users/alice/sessions/s1"), { ...START, id: "s1" }));
  });

  it("rejects a client clock for the start times", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    await assertFails(start(db, { session: { startedAt: new Date("2026-01-01") } }));
    await assertFails(start(db, { session: { heartbeatAt: new Date("2026-01-01") } }));
    await assertFails(
      start(db, { session: { startedAt: new Date("2026-01-01"), heartbeatAt: serverTimestamp() } }),
    );
  });

  it("rejects the fields PRD 9.7 never stores", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    for (const extra of [
      { log: [{ kind: "start" }] },
      { plan: "read the chapter" },
      { whatGotInTheWay: "a phone call" },
      { screenshots: ["data:image/jpeg;base64,AAAA"] },
      { activityLog: [] },
    ]) {
      await assertFails(start(db, { id: `s-${Object.keys(extra)[0]}`, session: extra }));
    }
  });

  it("checks keyNames values, not only the list and its keys", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    await assertFails(
      start(db, { id: "s-map", session: { keyNames: [{ log: "x".repeat(100_000) }] } }),
    );
    await assertFails(start(db, { id: "s-long", session: { keyNames: ["x".repeat(41)] } }));
    await assertFails(
      start(db, { id: "s-mixed", session: { keyNames: ["lesson 4", { plan: "secret" }] } }),
    );
    await assertFails(start(db, { id: "s-empty", session: { keyNames: [""] } }));
    await assertFails(start(db, { id: "s-six", session: { keyNames: Array(6).fill("label") } }));

    await assertSucceeds(start(db, { id: "s-ok", session: { keyNames: ["lesson 4"] } }));
  });

  it("refreshes the heartbeat on the record and the slot with server time", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    await start(db);

    const batch = writeBatch(db);
    batch.update(doc(db, "users/alice/sessions/s1"), { heartbeatAt: serverTimestamp() });
    batch.update(doc(db, SLOT), { heartbeatAt: serverTimestamp() });
    await assertSucceeds(batch.commit());

    await assertFails(
      updateDoc(doc(db, "users/alice/sessions/s1"), { heartbeatAt: new Date("2026-01-01") }),
    );
    await assertFails(
      updateDoc(doc(db, "users/alice/sessions/s1"), {
        heartbeatAt: serverTimestamp(),
        goal: "something else",
      }),
    );
  });

  it("denies a heartbeat after another session took over the slot", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    await start(db, { id: "s1" });
    await makeStale(SLOT, "heartbeatAt");
    await start(db, { id: "s2" });

    // The old tab wakes and tries to stay fresh while s2 runs.
    await assertFails(
      updateDoc(doc(db, "users/alice/sessions/s1"), { heartbeatAt: serverTimestamp() }),
    );

    const taker = writeBatch(db);
    taker.update(doc(db, "users/alice/sessions/s2"), { heartbeatAt: serverTimestamp() });
    taker.update(doc(db, SLOT), { heartbeatAt: serverTimestamp() });
    await assertSucceeds(taker.commit());
  });

  it("ties the slot to a session record the user has", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();

    // A slot pointing at a session that does not exist would leave every
    // device showing "in progress" for three minutes.
    await assertFails(
      setDoc(doc(db, SLOT), { sessionId: "ghost", heartbeatAt: serverTimestamp() }),
    );

    await start(db, { id: "s1" });
    // Even a stale slot can only be taken over by a record that exists.
    await makeStale(SLOT, "heartbeatAt");
    await assertFails(
      updateDoc(doc(db, SLOT), { sessionId: "ghost", heartbeatAt: serverTimestamp() }),
    );
  });

  it("releases the slot only with a finished record or a stale slot", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    await start(db, { id: "s1" });

    // A live slot for a live record cannot be deleted just to free it.
    await assertFails(deleteDoc(doc(db, SLOT)));

    await makeStale(SLOT, "heartbeatAt");
    await assertSucceeds(deleteDoc(doc(db, SLOT)));

    // The finish transaction still releases its own slot.
    await start(db, { id: "s2" });
    await assertSucceeds(finish(db, {}, { id: "s2" }));
  });

  it("finishes with server time, releases the slot and stores no log or plan", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    await start(db);
    await assertSucceeds(finish(db));

    const stored = await getDoc(doc(db, "users/alice/sessions/s1"));
    expect(stored.data()).toMatchObject({
      status: "finished",
      outcome: "completed",
      verdict: "done",
      summary: "Worked through lesson 4.",
      completionSource: "buddy",
    });
    expect(stored.data()).not.toHaveProperty("log");
    expect(stored.data()).not.toHaveProperty("plan");

    // The released slot lets the next session start.
    await assertSucceeds(start(db, { id: "s2" }));
  });

  it("stores the worked time and refuses more than the server elapsed", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    await start(db);
    await assertSucceeds(finish(db, { workedMinutes: 0 }));
    const saved = await getDoc(doc(db, "users/alice/sessions/s1"));
    expect(saved.get("workedMinutes")).toBe(0);

    // An active record old enough to have worked 25 minutes, seeded past the
    // rules because a start always stamps the current server time.
    const startedAt = new Date(Date.now() - 30 * 60 * 1000);
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "users/alice/sessions/s-old"), {
        ...START,
        id: "s-old",
        planGiven: false,
        status: "active",
        startedAt,
        heartbeatAt: new Date(),
      });
    });

    await assertFails(finish(db, { workedMinutes: 31 }, { id: "s-old", deleteSlot: false }));
    await assertFails(finish(db, { workedMinutes: -1 }, { id: "s-old", deleteSlot: false }));
    await assertSucceeds(finish(db, { workedMinutes: 25 }, { id: "s-old", deleteSlot: false }));
  });

  it("rejects a claimed but unfinished finish, a client endedAt and extra fields", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    await start(db);

    await assertFails(finish(db, { endedAt: new Date("2026-01-01") }));
    await assertFails(finish(db, { log: [{ kind: "end" }] }));
    await assertFails(finish(db, { plan: "a plan" }));
    await assertFails(finish(db, { whatGotInTheWay: "a call" }));
    await assertFails(finish(db, { goal: "changed after the fact" }));
    await assertFails(finish(db, { status: "active" }));
  });

  it("checks extension values, not only the list", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    await start(db);

    await assertFails(finish(db, { extensionsMinutes: [{ whatGotInTheWay: "a call" }] }));
    await assertFails(finish(db, { extensionsMinutes: [0] }));
    await assertFails(finish(db, { extensionsMinutes: [61] }));
    await assertFails(finish(db, { extensionsMinutes: [1.5] }));
    await assertFails(finish(db, { extensionsMinutes: Array(51).fill(1) }));
    await assertSucceeds(finish(db, { extensionsMinutes: [5, 10] }));
  });

  it("allows the longest extension list the cap permits, and denies one more", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    // Forty-seven 5-minute extensions fill the 240-minute cap. The save must
    // stay under Firestore's 1,000-expression budget, not just pass on size.
    await start(db, { id: "s-long" });
    await assertSucceeds(finish(db, { extensionsMinutes: Array(47).fill(5) }, { id: "s-long" }));

    await start(db, { id: "s-too-long" });
    await assertFails(finish(db, { extensionsMinutes: Array(48).fill(5) }, { id: "s-too-long" }));
    await assertFails(
      finish(db, { extensionsMinutes: [...Array(46).fill(5), 61] }, { id: "s-too-long" }),
    );
    await assertFails(
      finish(db, { extensionsMinutes: [...Array(46).fill(5), 1.5] }, { id: "s-too-long" }),
    );
  });

  it("only marks a stale active record Interrupted, at its last heartbeat", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    await start(db);

    await assertFails(
      updateDoc(doc(db, "users/alice/sessions/s1"), {
        status: "finished",
        outcome: "interrupted",
        endedAt: serverTimestamp(),
      }),
    );

    await makeStale("users/alice/sessions/s1", "heartbeatAt");
    // Noticing it late must not inflate the duration.
    await assertFails(
      updateDoc(doc(db, "users/alice/sessions/s1"), {
        status: "finished",
        outcome: "interrupted",
        endedAt: serverTimestamp(),
      }),
    );
    const record = await getDoc(doc(db, "users/alice/sessions/s1"));
    await assertSucceeds(
      updateDoc(doc(db, "users/alice/sessions/s1"), {
        status: "finished",
        outcome: "interrupted",
        endedAt: record.data()?.heartbeatAt,
      }),
    );
  });

  it("keeps the record and the slot owner-only", async () => {
    const alice = testEnv.authenticatedContext("alice").firestore();
    await start(alice);

    const bob = testEnv.authenticatedContext("bob").firestore();
    await assertFails(getDoc(doc(bob, "users/alice/sessions/s1")));
    await assertFails(getDoc(doc(bob, SLOT)));
    await assertFails(setDoc(doc(bob, "users/alice/sessions/s9"), { ...START, id: "s9" }));

    const signedOut = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(signedOut, "users/alice/sessions/s1")));
    await assertFails(getDoc(doc(signedOut, SLOT)));
  });
});
