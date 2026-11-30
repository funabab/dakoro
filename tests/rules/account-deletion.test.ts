import { readFileSync } from "node:fs";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc, writeBatch } from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";

let testEnv: RulesTestEnvironment;

const [emulatorHost, emulatorPort] = (
  process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080"
).split(":");

/** Every record a guest's account can hold (TECH-STACK 8). */
const RECORDS = [
  "users/alice/sessions/s1",
  "users/alice/sessionState/current",
  "users/alice/routines/r1",
  "users/alice/activity/session-s1",
  "users/alice/awards/first-anchor",
  "users/alice/routineState/main",
];

const schedule = {
  rule: "FREQ=WEEKLY;BYDAY=MO,TH",
  start: "2026-11-30",
  time: "07:00",
  timeZone: "Europe/Berlin",
};

type RulesDb = ReturnType<ReturnType<RulesTestEnvironment["authenticatedContext"]>["firestore"]>;

/**
 * The four writes that create a new record, with the payloads the app writes.
 * The session start claims the one-session slot in the same batch. Returned as
 * thunks so a test can run them with `assertSucceeds` and `assertFails`.
 */
function newRecordWrites(
  db: RulesDb,
  userId: string,
  ids: { session: string; routine: string; activity: string },
): Array<() => Promise<void>> {
  const start = writeBatch(db);
  start.set(doc(db, `users/${userId}/sessions/${ids.session}`), {
    id: ids.session,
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
  });
  start.set(doc(db, `users/${userId}/sessionState/current`), {
    sessionId: ids.session,
    heartbeatAt: serverTimestamp(),
  });

  return [
    () => start.commit(),
    () =>
      setDoc(doc(db, `users/${userId}/routines/${ids.routine}`), {
        id: ids.routine,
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
      }),
    () =>
      setDoc(doc(db, `users/${userId}/activity/${ids.activity}`), {
        kind: "award",
        at: serverTimestamp(),
        awardId: "meet-buddy",
        tier: null,
        change: "earned",
      }),
    () =>
      setDoc(doc(db, `users/${userId}/awards/meet-buddy`), {
        id: "meet-buddy",
        tier: null,
        progress: 0,
        earnedAt: null,
        seenAt: null,
      }),
  ];
}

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
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, "users/alice"), {
      timeZone: "Africa/Lagos",
      createdAt: new Date("2026-11-01T08:00:00.000Z"),
    });
    for (const path of RECORDS) await setDoc(doc(db, path), { seeded: true });
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

describe("account deletion", () => {
  it("keeps every record undeletable until the account is marked", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    for (const path of RECORDS) await assertFails(deleteDoc(doc(db, path)));
    await assertFails(deleteDoc(doc(db, "users/alice")));
  });

  it("deletes every record once the owner marks the account, then the user record", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    const user = doc(db, "users/alice");

    await assertSucceeds(updateDoc(user, { deletingAt: serverTimestamp() }));
    for (const path of RECORDS) await assertSucceeds(deleteDoc(doc(db, path)));
    await assertSucceeds(deleteDoc(user));
  });

  it("never lets another user delete the records, even after the mark", async () => {
    const alice = testEnv.authenticatedContext("alice").firestore();
    await assertSucceeds(updateDoc(doc(alice, "users/alice"), { deletingAt: serverTimestamp() }));

    const bob = testEnv.authenticatedContext("bob").firestore();
    for (const path of RECORDS) await assertFails(deleteDoc(doc(bob, path)));
    await assertFails(deleteDoc(doc(bob, "users/alice")));
  });

  it("never lets a signed-out visitor delete anything", async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(updateDoc(doc(db, "users/alice"), { deletingAt: serverTimestamp() }));
    for (const path of RECORDS) await assertFails(deleteDoc(doc(db, path)));
  });

  it("requires the server's time for the mark", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    await assertFails(
      updateDoc(doc(db, "users/alice"), { deletingAt: new Date("2026-01-01T00:00:00.000Z") }),
    );
  });

  it("cannot be unmarked or edited once marked", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    const user = doc(db, "users/alice");
    await assertSucceeds(updateDoc(user, { deletingAt: serverTimestamp() }));

    await assertFails(updateDoc(user, { deletingAt: null }));
    await assertFails(updateDoc(user, { timeZone: "Europe/Berlin" }));
    // A retried deletion may stamp the mark again, with the server's time.
    await assertSucceeds(updateDoc(user, { deletingAt: serverTimestamp() }));
  });

  it("still allows an ordinary update before the mark", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    await assertSucceeds(
      updateDoc(doc(db, "users/alice"), { buddy: { userName: "Ada", avatar: { kind: "eri" } } }),
    );
  });

  it("refuses every new record once the account is marked for deletion", async () => {
    // A live listener's late write must not leave one orphaned document under
    // the deleted user. The same writes pass for a clean account, so only the
    // mark can be refusing them here.
    const clean = testEnv.authenticatedContext("dave").firestore();
    await assertSucceeds(
      setDoc(doc(clean, "users/dave"), {
        timeZone: "Europe/Berlin",
        createdAt: serverTimestamp(),
      }),
    );
    for (const write of newRecordWrites(clean, "dave", {
      session: "s1",
      routine: "r1",
      activity: "award",
    })) {
      await assertSucceeds(write());
    }

    const db = testEnv.authenticatedContext("alice").firestore();
    await assertSucceeds(updateDoc(doc(db, "users/alice"), { deletingAt: serverTimestamp() }));
    for (const write of newRecordWrites(db, "alice", {
      session: "s9",
      routine: "r9",
      activity: "late",
    })) {
      await assertFails(write());
    }
  });

  it("refuses a late last-visit stamp, even after the document is deleted", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    const lastVisit = doc(db, "users/alice/routineState/main");

    await assertSucceeds(setDoc(lastVisit, { lastVisitAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(db, "users/alice"), { deletingAt: serverTimestamp() }));

    await assertFails(setDoc(lastVisit, { lastVisitAt: serverTimestamp() }));
    // Deleting the document is part of the account deletion; creating it
    // again afterwards is still a late write and is refused.
    await assertSucceeds(deleteDoc(lastVisit));
    await assertFails(setDoc(lastVisit, { lastVisitAt: serverTimestamp() }));
  });

  it("lets a marked account delete a full batch of log entries", async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const admin = context.firestore();
      const seed = writeBatch(admin);
      for (let index = 0; index < 450; index++) {
        seed.set(doc(admin, `users/alice/activity/entry-${index}`), { seeded: true });
      }
      await seed.commit();
    });

    const db = testEnv.authenticatedContext("alice").firestore();
    await assertSucceeds(updateDoc(doc(db, "users/alice"), { deletingAt: serverTimestamp() }));

    const batch = writeBatch(db);
    for (let index = 0; index < 450; index++) {
      batch.delete(doc(db, `users/alice/activity/entry-${index}`));
    }
    await assertSucceeds(batch.commit());
  });
});
