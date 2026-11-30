import { readFileSync } from "node:fs";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

let testEnv: RulesTestEnvironment;

/** The emulator `firebase emulators:exec` started; 8080 is the project default. */
const [emulatorHost, emulatorPort] = (
  process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080"
).split(":");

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

const schedule = {
  rule: "FREQ=WEEKLY;BYDAY=MO,TH",
  start: "2026-11-30",
  time: "07:00",
  timeZone: "Europe/Berlin",
};

const pinned = {
  occurrenceId: "r1_1796000400000",
  start: 1_796_000_400_000,
  name: "Morning reading",
  goal: "Read one chapter",
  where: "on-screen",
  mode: "focused",
  minutes: 25,
  keyNames: ["book"],
};

function routine(overrides: Record<string, unknown> = {}) {
  return {
    id: "r1",
    name: "Morning reading",
    goal: "Read one chapter",
    where: "on-screen",
    mode: "focused",
    minutes: 25,
    keyNames: ["book"],
    schedule,
    createdAt: serverTimestamp(),
    updatedAt: null,
    deletedAt: null,
    pinned: null,
    ...overrides,
  };
}

function activity(overrides: Record<string, unknown> = {}) {
  return {
    kind: "routine-created",
    routineId: "r1",
    routineName: "Morning reading",
    occurrenceId: null,
    occurrenceAt: null,
    at: serverTimestamp(),
    ...overrides,
  };
}

async function seedRoutine(overrides: Record<string, unknown> = {}) {
  const db = testEnv.authenticatedContext("alice").firestore();
  const ref = doc(db, "users/alice/routines/r1");
  await setDoc(ref, routine(overrides));
  return ref;
}

describe("routines (PRD 9.11)", () => {
  it("lets the owner create, read, edit and soft-delete a routine", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    const ref = doc(db, "users/alice/routines/r1");
    await assertSucceeds(setDoc(ref, routine()));
    await assertSucceeds(getDoc(ref));

    await assertSucceeds(updateDoc(ref, { name: "Evening reading", updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(ref, { deletedAt: serverTimestamp() }));

    const snapshot = await getDoc(ref);
    const data = snapshot.data();
    expect(data?.deletedAt).toBeDefined();
    expect(data?.updatedAt).toBeDefined();
  });

  it("keeps routines owner-only", async () => {
    await seedRoutine();
    const bob = testEnv.authenticatedContext("bob").firestore();
    await assertFails(getDoc(doc(bob, "users/alice/routines/r1")));
    await assertFails(
      setDoc(doc(bob, "users/alice/routines/r1"), routine({ createdAt: serverTimestamp() })),
    );
    const signedOut = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(signedOut, "users/alice/routines/r1")));
  });

  it("requires server time and the closed shape on create", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    const ref = doc(db, "users/alice/routines/r1");
    await assertFails(setDoc(ref, routine({ createdAt: new Date("2026-01-01") })));
    await assertFails(setDoc(ref, routine({ updatedAt: serverTimestamp() })));
    await assertFails(setDoc(ref, routine({ deletedAt: serverTimestamp() })));
    await assertFails(setDoc(ref, routine({ pinned })));
    await assertFails(setDoc(ref, routine({ extra: true })));
    await assertFails(setDoc(ref, routine({ id: "r2" })));
  });

  it("checks the setup, the schedule and the limits", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    const ref = doc(db, "users/alice/routines/r1");
    const invalid = [
      { name: "" },
      { name: "a".repeat(41) },
      { goal: "a".repeat(2001) },
      { where: "elsewhere" },
      { where: "offline", mode: "focused" },
      { where: "on-screen", mode: null },
      { minutes: 0 },
      { minutes: 1441 },
      { minutes: 25.5 },
      { keyNames: ["a", "b", "c", "d", "e", "f"] },
      { keyNames: ["a".repeat(41)] },
      { schedule: { ...schedule, time: "7:00" } },
      { schedule: { ...schedule, start: "2026-1-1" } },
      { schedule: { ...schedule, timeZone: "" } },
      { schedule: { ...schedule, timeZone: "Europe/Berlin;drop" } },
      { schedule: { ...schedule, rule: "" } },
      { schedule: { ...schedule, rule: "LOL" } },
      { schedule: { ...schedule, rule: "FREQ=DAILY;DROP=TABLE" } },
      { schedule: { ...schedule, rule: "freq=daily" } },
      { schedule: { ...schedule, extra: true } },
    ];
    for (const change of invalid) {
      await assertFails(setDoc(ref, routine(change)));
    }

    // An offline routine carries no mode and no key names.
    await assertSucceeds(setDoc(ref, routine({ where: "offline", mode: null, keyNames: [] })));
    const other = doc(db, "users/alice/routines/r2");
    await assertSucceeds(setDoc(other, routine({ id: "r2" })));
  });

  it("only moves updatedAt on an edit and never rewrites createdAt", async () => {
    const ref = await seedRoutine();
    await assertFails(updateDoc(ref, { name: "New name" }));
    await assertFails(updateDoc(ref, { name: "New name", updatedAt: new Date("2026-01-01") }));
    await assertFails(
      updateDoc(ref, { createdAt: serverTimestamp(), updatedAt: serverTimestamp() }),
    );
    await assertFails(updateDoc(ref, { extra: true, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { id: "r2", updatedAt: serverTimestamp() }));
  });

  it("pins the occurrence in the window and clears it without an edit", async () => {
    const ref = await seedRoutine();
    await assertSucceeds(updateDoc(ref, { pinned, updatedAt: serverTimestamp() }));
    // Clearing a pin must not double as an edit.
    await assertFails(updateDoc(ref, { name: "Renamed", pinned: null }));
    await assertSucceeds(updateDoc(ref, { pinned: null }));

    // Clearing an already empty pin is not a write the app makes.
    await assertFails(updateDoc(ref, { pinned: null }));
    // A pin must be the full setup.
    await assertFails(
      updateDoc(ref, { pinned: { ...pinned, minutes: 0 }, updatedAt: serverTimestamp() }),
    );
    await assertFails(
      updateDoc(ref, {
        pinned: { ...pinned, occurrenceId: "x".repeat(129) },
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it("refuses a hard delete and edits after the soft delete", async () => {
    const ref = await seedRoutine();
    // A soft delete may not double as an edit either.
    await assertFails(updateDoc(ref, { name: "Renamed", deletedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(ref, { deletedAt: serverTimestamp() }));
    await assertSucceeds(getDoc(ref));
    await assertFails(updateDoc(ref, { name: "Again", updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { deletedAt: serverTimestamp() }));
    await assertFails(deleteDoc(ref));
  });
});

describe("routine activity (PRD 9.12)", () => {
  const MINUTE = 60_000;
  const DAY = 24 * 60 * MINUTE;
  const future = () => Date.now() + 365 * DAY;
  const past = () => Date.now() - 365 * DAY;

  it("accepts one entry per kind with the server's time", async () => {
    await seedRoutine();
    const db = testEnv.authenticatedContext("alice").firestore();
    const kinds = ["routine-created", "routine-changed", "routine-deleted"];
    for (const [index, kind] of kinds.entries()) {
      await assertSucceeds(
        setDoc(doc(db, `users/alice/activity/life-${index}`), activity({ kind })),
      );
    }
    await assertSucceeds(
      setDoc(
        doc(db, "users/alice/activity/skip"),
        activity({
          kind: "routine-skipped",
          occurrenceId: "r1_future",
          occurrenceAt: future(),
        }),
      ),
    );
    await assertSucceeds(
      setDoc(
        doc(db, "users/alice/activity/miss"),
        activity({
          kind: "routine-missed",
          occurrenceId: "r1_past",
          occurrenceAt: past(),
        }),
      ),
    );
  });

  it("enforces the event's timing: a skip before its start, a miss after its window", async () => {
    await seedRoutine();
    const db = testEnv.authenticatedContext("alice").firestore();
    const now = Date.now();
    const skip = (occurrenceAt: number) =>
      activity({ kind: "routine-skipped", occurrenceId: `r1_${occurrenceAt}`, occurrenceAt });
    const miss = (occurrenceAt: number) =>
      activity({ kind: "routine-missed", occurrenceId: `r1_${occurrenceAt}`, occurrenceAt });

    await assertFails(setDoc(doc(db, "users/alice/activity/skip-past"), skip(now - MINUTE)));
    await assertSucceeds(setDoc(doc(db, "users/alice/activity/skip-future"), skip(now + MINUTE)));
    await assertFails(setDoc(doc(db, "users/alice/activity/miss-future"), miss(now + MINUTE)));
    // Five minutes after the start is still inside the ten-minute window.
    await assertFails(setDoc(doc(db, "users/alice/activity/miss-inside"), miss(now - 5 * MINUTE)));
    await assertSucceeds(
      setDoc(doc(db, "users/alice/activity/miss-closed"), miss(now - 11 * MINUTE)),
    );
  });

  it("allows a skip or miss only for a live routine", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    const now = Date.now();
    const skip = activity({
      kind: "routine-skipped",
      occurrenceId: "r1_future",
      occurrenceAt: now + MINUTE,
    });
    await assertFails(setDoc(doc(db, "users/alice/activity/orphan"), skip));

    const ref = await seedRoutine();
    await assertSucceeds(setDoc(doc(db, "users/alice/activity/live"), skip));

    await assertSucceeds(updateDoc(ref, { deletedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(db, "users/alice/activity/deleted"), skip));
  });

  it("rejects a client clock, a bad shape and the wrong pair of fields", async () => {
    await seedRoutine();
    const db = testEnv.authenticatedContext("alice").firestore();
    const ref = doc(db, "users/alice/activity/entry");
    const invalid = [
      activity({ at: new Date("2026-01-01") }),
      activity({ kind: "routine-joined" }),
      activity({ kind: "routine-skipped" }),
      activity({ kind: "routine-missed", occurrenceId: "r1_1" }),
      activity({ kind: "routine-created", occurrenceId: "r1_1", occurrenceAt: 1 }),
      activity({ routineName: "" }),
      activity({ routineName: "a".repeat(41) }),
      activity({ routineId: "" }),
      activity({
        kind: "routine-skipped",
        occurrenceId: "r1_1",
        occurrenceAt: -1,
      }),
      activity({ extra: true }),
    ];
    for (const entry of invalid) {
      await assertFails(setDoc(ref, entry));
    }
  });

  it("is permanent and owner-only", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    const ref = doc(db, "users/alice/activity/entry");
    await assertSucceeds(setDoc(ref, activity()));
    await assertFails(updateDoc(ref, { kind: "routine-changed" }));
    await assertFails(deleteDoc(ref));

    const bob = testEnv.authenticatedContext("bob").firestore();
    await assertFails(getDoc(doc(bob, "users/alice/activity/entry")));
    await assertFails(setDoc(doc(bob, "users/alice/activity/other"), activity()));
    const signedOut = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(signedOut, "users/alice/activity/entry")));
  });

  it("serves the dashboard's skip query with no composite index", async () => {
    await seedRoutine();
    const db = testEnv.authenticatedContext("alice").firestore();
    const now = Date.now();
    const DAY = 86_400_000;
    // Misses and skips share the collection; the query must need neither an
    // index nor a read of the misses. Two equality filters merge single-field
    // indexes, so firestore.indexes.json stays empty.
    for (const day of [1, 2, 3]) {
      await assertSucceeds(
        setDoc(
          doc(db, `users/alice/activity/miss-${day}`),
          activity({
            kind: "routine-missed",
            occurrenceId: `r1_${now - day * DAY}`,
            occurrenceAt: now - day * DAY,
          }),
        ),
      );
    }
    await assertSucceeds(
      setDoc(
        doc(db, "users/alice/activity/skip"),
        activity({
          kind: "routine-skipped",
          occurrenceId: `r1_${now + DAY}`,
          occurrenceAt: now + DAY,
        }),
      ),
    );

    const snapshot = await assertSucceeds(
      getDocs(
        query(
          collection(db, "users/alice/activity"),
          where("routineId", "in", ["r1"]),
          where("kind", "==", "routine-skipped"),
        ),
      ),
    );
    expect(snapshot.docs.map((document) => document.id)).toEqual(["skip"]);
  });
});

describe("the last visit (PRD 9.11)", () => {
  it("keeps only the server's time", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    const ref = doc(db, "users/alice/routineState/main");
    await assertFails(setDoc(ref, { lastVisitAt: new Date("2026-01-01") }));
    await assertSucceeds(setDoc(ref, { lastVisitAt: serverTimestamp() }));
    await assertSucceeds(setDoc(ref, { lastVisitAt: serverTimestamp() }));
    await assertFails(setDoc(ref, { lastVisitAt: serverTimestamp(), extra: true }));
    await assertSucceeds(getDoc(ref));
    await assertFails(deleteDoc(ref));
  });
});
