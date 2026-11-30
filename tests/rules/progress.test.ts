import { readFileSync } from "node:fs";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import type { Firestore } from "firebase/firestore";
import * as firestoreSdk from "firebase/firestore";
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
import { createProgressApi } from "~/lib/progress/api";
import { createFirestoreProgressStore } from "~/lib/progress/firestore-progress";

let testEnv: RulesTestEnvironment;

// `firebase emulators:exec` exports the port it chose, so another emulator
// already holding 8080 (a second worktree, for example) does not break this.
const emulator = (process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080").split(":");
const projectId = process.env.GCLOUD_PROJECT || "demo-dakoro";

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: {
      rules: readFileSync("firestore.rules", "utf8"),
      host: emulator[0] ?? "127.0.0.1",
      port: Number(emulator[1] ?? 8080),
    },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

afterAll(async () => {
  await testEnv.cleanup();
});

type RulesDb = ReturnType<ReturnType<RulesTestEnvironment["authenticatedContext"]>["firestore"]>;

const STARTED = Date.parse("2026-11-20T09:00:00.000Z");

/** A finished session record, written past the rules; activity needs one. */
async function seedActivitySession(id: string, outcome: string): Promise<void> {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), `users/alice/sessions/${id}`), {
      id,
      goal: "finish lesson 4",
      keyNames: [],
      place: "on-screen",
      mode: "focused",
      durationMinutes: 25,
      routineOccurrenceId: null,
      planGiven: false,
      status: "finished",
      outcome,
      verdict: null,
      summary: null,
      completionSource: null,
      extensionsMinutes: [],
      workedMinutes: 25,
      offTaskNudges: 0,
      idleNudges: 0,
      technicalIssue: null,
      startedAt: new Date(STARTED),
      heartbeatAt: new Date(STARTED + 20 * 60_000),
      endedAt: new Date(STARTED + 25 * 60_000),
    });
  });
}

/** A live routine, written past the rules; a skip or a miss names one. */
async function seedRoutine(): Promise<void> {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "users/alice/routines/routine-1"), {
      id: "routine-1",
      name: "Morning reading",
      goal: "Read one chapter",
      where: "on-screen",
      mode: "focused",
      minutes: 25,
      keyNames: [],
      schedule: {
        rule: "FREQ=DAILY",
        start: "2026-11-20",
        time: "09:00",
        timeZone: "UTC",
      },
      createdAt: new Date(STARTED),
      updatedAt: null,
      deletedAt: null,
      pinned: null,
    });
  });
}

function sessionEntry(overrides: Record<string, unknown> = {}) {
  return {
    kind: "session-completed",
    sessionId: "s1",
    outcome: "completed",
    place: "on-screen",
    mode: "focused",
    minutes: 25,
    completionSource: "buddy",
    verdict: "done",
    planGiven: false,
    offTaskNudges: 0,
    idleNudges: 0,
    extensionsCount: 0,
    startedAt: STARTED,
    issue: null,
    routineId: null,
    routineOccurrenceId: null,
    at: serverTimestamp(),
    ...overrides,
  };
}

function routineEntry(kind: string, overrides: Record<string, unknown> = {}) {
  return {
    kind,
    routineId: "routine-1",
    routineName: "Morning reading",
    occurrenceId: "occ-1",
    occurrenceAt: STARTED,
    at: serverTimestamp(),
    ...overrides,
  };
}

function awardEntry(overrides: Record<string, unknown> = {}) {
  return {
    kind: "award",
    awardId: "first-anchor",
    tier: null,
    change: "earned",
    at: serverTimestamp(),
    ...overrides,
  };
}

const LOCKED_AWARD = {
  id: "anchored",
  tier: null,
  progress: 3,
  earnedAt: null,
  seenAt: null,
};

describe("the activity log rules (PRD 9.12)", () => {
  it("accepts every entry kind the app writes", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    await seedActivitySession("s1", "completed");
    await seedActivitySession("s2", "not-completed");
    await seedActivitySession("s3", "interrupted");
    await seedActivitySession("s4", "technical-issue");
    await seedRoutine();
    const entries: [string, Record<string, unknown>][] = [
      ["session-s1", sessionEntry()],
      [
        "session-s2",
        sessionEntry({
          sessionId: "s2",
          kind: "session-not-completed",
          outcome: "not-completed",
        }),
      ],
      [
        "session-s3",
        sessionEntry({
          sessionId: "s3",
          kind: "session-interrupted",
          outcome: "interrupted",
          verdict: null,
          completionSource: null,
        }),
      ],
      [
        "session-s4",
        sessionEntry({
          sessionId: "s4",
          kind: "session-technical-issue",
          outcome: "technical-issue",
          issue: "on-device model unavailable",
          verdict: null,
          completionSource: null,
        }),
      ],
      [
        "ext-1",
        {
          kind: "session-extended",
          sessionId: "s1",
          minutes: 5,
          at: serverTimestamp(),
        },
      ],
      ["missed-occ-1", routineEntry("routine-missed")],
      ["skipped-occ-1", routineEntry("routine-skipped", { occurrenceAt: Date.now() + 60_000 })],
      ["created-r1", routineEntry("routine-created", { occurrenceId: null, occurrenceAt: null })],
      ["changed-r1", routineEntry("routine-changed", { occurrenceId: null, occurrenceAt: null })],
      ["deleted-r1", routineEntry("routine-deleted", { occurrenceId: null, occurrenceAt: null })],
      ["award-first-anchor", awardEntry()],
      [
        "award-anchored-bronze",
        awardEntry({ awardId: "anchored", tier: "bronze", change: "upgraded" }),
      ],
    ];
    for (const [id, entry] of entries) {
      await assertSucceeds(setDoc(doc(db, `users/alice/activity/${id}`), entry));
    }
  });

  it("rejects a device clock for the entry time", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    await assertFails(
      setDoc(doc(db, "users/alice/activity/session-s1"), {
        ...sessionEntry(),
        at: new Date(),
      }),
    );
  });

  it("rejects a shape from another kind or a missing required field", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    await assertFails(
      setDoc(doc(db, "users/alice/activity/session-s1"), {
        ...sessionEntry(),
        awardId: "first-anchor",
      }),
    );
    const { sessionId: _sessionId, ...missingSession } = sessionEntry();
    await assertFails(setDoc(doc(db, "users/alice/activity/session-s1"), missingSession));
    await assertFails(
      setDoc(doc(db, "users/alice/activity/routine-missed-1"), {
        ...routineEntry("routine-missed", { occurrenceId: null }),
      }),
    );
    await assertFails(
      setDoc(doc(db, "users/alice/activity/award-first-anchor"), {
        ...awardEntry({ tier: "platinum" }),
      }),
    );
    await assertFails(
      setDoc(doc(db, "users/alice/activity/award-unknown"), {
        ...awardEntry({ awardId: "not-an-award" }),
      }),
    );
    await assertFails(
      setDoc(doc(db, "users/alice/activity/award-first-anchor-bronze"), {
        ...awardEntry({ awardId: "first-anchor", tier: "bronze" }),
      }),
    );
    await assertFails(
      setDoc(doc(db, "users/alice/activity/award-anchored"), {
        ...awardEntry({ awardId: "anchored", tier: null }),
      }),
    );
    await assertFails(
      setDoc(doc(db, "users/alice/activity/unknown"), {
        kind: "session-surprise",
        at: serverTimestamp(),
      }),
    );
  });

  it("refuses a session entry without the matching finished record", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    await assertFails(
      setDoc(
        doc(db, "users/alice/activity/session-missing"),
        sessionEntry({ sessionId: "missing" }),
      ),
    );

    await seedActivitySession("s-wrong", "not-completed");
    await assertFails(
      setDoc(
        doc(db, "users/alice/activity/session-s-wrong"),
        sessionEntry({ sessionId: "s-wrong" }),
      ),
    );
  });

  it("is append-only: no update, no delete, no clearing", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    await seedActivitySession("s1", "completed");
    await assertSucceeds(setDoc(doc(db, "users/alice/activity/session-s1"), sessionEntry()));
    await assertFails(updateDoc(doc(db, "users/alice/activity/session-s1"), { minutes: 1 }));
    await assertFails(deleteDoc(doc(db, "users/alice/activity/session-s1")));
    await assertSucceeds(getDoc(doc(db, "users/alice/activity/session-s1")));
  });

  it("keeps one user's log away from everyone else", async () => {
    const alice = testEnv.authenticatedContext("alice").firestore();
    await seedActivitySession("s1", "completed");
    await assertSucceeds(setDoc(doc(alice, "users/alice/activity/session-s1"), sessionEntry()));
    const bob = testEnv.authenticatedContext("bob").firestore();
    await assertFails(getDoc(doc(bob, "users/alice/activity/session-s1")));
    await assertFails(setDoc(doc(bob, "users/alice/activity/session-s1"), sessionEntry()));
    const signedOut = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(signedOut, "users/alice/activity/session-s1")));
  });
});

describe("the award rules (PRD 9.14)", () => {
  it("accepts a locked record and an earned record", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    await assertSucceeds(setDoc(doc(db, "users/alice/awards/anchored"), LOCKED_AWARD));
    await assertSucceeds(
      setDoc(doc(db, "users/alice/awards/on-a-roll"), {
        id: "on-a-roll",
        tier: "bronze",
        progress: 3,
        earnedAt: serverTimestamp(),
        seenAt: null,
      }),
    );
    await assertSucceeds(
      setDoc(doc(db, "users/alice/awards/first-anchor"), {
        id: "first-anchor",
        tier: null,
        progress: 1,
        earnedAt: serverTimestamp(),
        seenAt: null,
      }),
    );
  });

  it("keeps award ids and tiers inside the catalog", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    await assertFails(
      setDoc(doc(db, "users/alice/awards/not-an-award"), {
        ...LOCKED_AWARD,
        id: "not-an-award",
      }),
    );
    await assertFails(
      setDoc(doc(db, "users/alice/awards/first-anchor"), {
        id: "first-anchor",
        tier: "bronze",
        progress: 1,
        earnedAt: serverTimestamp(),
        seenAt: null,
      }),
    );
    // A tier has to be reachable from the stored progress.
    await assertFails(
      setDoc(doc(db, "users/alice/awards/badge-collector"), {
        id: "badge-collector",
        tier: "diamond",
        progress: 5,
        earnedAt: serverTimestamp(),
        seenAt: null,
      }),
    );
    await assertSucceeds(
      setDoc(doc(db, "users/alice/awards/badge-collector"), {
        id: "badge-collector",
        tier: "diamond",
        progress: 27,
        earnedAt: serverTimestamp(),
        seenAt: null,
      }),
    );
  });

  it("refuses to stamp an earned time from the device or to start seen", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    await assertFails(
      setDoc(doc(db, "users/alice/awards/on-a-roll"), {
        id: "on-a-roll",
        tier: "bronze",
        progress: 3,
        earnedAt: new Date(),
        seenAt: null,
      }),
    );
    await assertFails(
      setDoc(doc(db, "users/alice/awards/on-a-roll"), {
        id: "on-a-roll",
        tier: "bronze",
        progress: 3,
        earnedAt: serverTimestamp(),
        seenAt: serverTimestamp(),
      }),
    );
  });

  it("moves progress and tiers forward, never down", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    const path = "users/alice/awards/anchored";
    await assertSucceeds(setDoc(doc(db, path), LOCKED_AWARD));

    await assertSucceeds(updateDoc(doc(db, path), { progress: 4 }));
    await assertFails(updateDoc(doc(db, path), { progress: 2 }));

    // First tier: the earned time is stamped now and it is unseen.
    await assertSucceeds(
      updateDoc(doc(db, path), {
        tier: "bronze",
        progress: 5,
        earnedAt: serverTimestamp(),
        seenAt: null,
      }),
    );
    await assertSucceeds(updateDoc(doc(db, path), { tier: "silver", progress: 25, seenAt: null }));
    await assertFails(updateDoc(doc(db, path), { tier: "bronze", progress: 25 }));
  });

  it("keeps the first earned time and only resets seen on a real upgrade", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    const path = "users/alice/awards/anchored";
    await assertSucceeds(
      setDoc(doc(db, path), {
        ...LOCKED_AWARD,
        tier: "bronze",
        progress: 5,
        earnedAt: serverTimestamp(),
      }),
    );
    const earned = (await getDoc(doc(db, path))).get("earnedAt");

    await assertSucceeds(updateDoc(doc(db, path), { seenAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(db, path), { seenAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(db, path), { seenAt: null }));
    await assertFails(updateDoc(doc(db, path), { earnedAt: serverTimestamp() }));

    // A real upgrade may reset seen so the new tier is celebrated.
    await assertSucceeds(updateDoc(doc(db, path), { tier: "silver", progress: 25, seenAt: null }));
    expect((await getDoc(doc(db, path))).get("earnedAt")).toEqual(earned);
  });

  it("cannot be deleted and is owner-only", async () => {
    const db = testEnv.authenticatedContext("alice").firestore();
    await assertSucceeds(setDoc(doc(db, "users/alice/awards/anchored"), LOCKED_AWARD));
    await assertFails(deleteDoc(doc(db, "users/alice/awards/anchored")));

    const bob = testEnv.authenticatedContext("bob").firestore();
    await assertFails(getDoc(doc(bob, "users/alice/awards/anchored")));
    await assertFails(setDoc(doc(bob, "users/alice/awards/anchored"), LOCKED_AWARD));
  });
});

describe("the progress store against the rules", () => {
  async function seedFinishedSession(
    id = "s1",
    overrides: Record<string, unknown> = {},
  ): Promise<void> {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      const batch = writeBatch(db);
      batch.set(doc(db, `users/alice/sessions/${id}`), {
        id,
        goal: "finish lesson 4",
        keyNames: [],
        place: "on-screen",
        mode: "focused",
        durationMinutes: 25,
        routineOccurrenceId: null,
        planGiven: false,
        status: "finished",
        outcome: "completed",
        verdict: "done",
        summary: "Done.",
        completionSource: "buddy",
        extensionsMinutes: [],
        workedMinutes: 25,
        offTaskNudges: 0,
        idleNudges: 0,
        technicalIssue: null,
        startedAt: new Date("2026-11-20T09:00:00.000Z"),
        heartbeatAt: new Date("2026-11-20T09:25:00.000Z"),
        endedAt: new Date("2026-11-20T09:25:00.000Z"),
        ...overrides,
      });
      await batch.commit();
    });
  }

  function storeFor(db: RulesDb, google = false) {
    return createFirestoreProgressStore({
      sdk: firestoreSdk,
      getDb: async () => db as unknown as Firestore,
      getUserId: () => "alice",
      isGoogleUser: () => google,
    });
  }

  it("evaluates a session, writes awards and their entries once", async () => {
    await seedFinishedSession();
    const db = testEnv.authenticatedContext("alice").firestore();
    const api = createProgressApi({ store: storeFor(db), now: () => Date.now() });

    const first = await api.evaluateAwards({ kind: "session", sessionId: "s1" });
    expect(first.celebrated.map((award) => award.awardId).sort()).toEqual([
      "first-anchor",
      "meet-buddy",
      "screen-time",
      "unbroken",
    ]);

    const anchored = await getDoc(doc(db, "users/alice/awards/anchored"));
    expect(anchored.data()).toMatchObject({ id: "anchored", tier: null, progress: 1 });

    const earned = await getDoc(doc(db, "users/alice/awards/first-anchor"));
    expect(earned.get("earnedAt")).toBeTruthy();
    expect(earned.get("seenAt")).toBeNull();

    const entries = await api.readActivity({ limit: 100 });
    expect(entries.items.filter((item) => item.kind === "award")).toHaveLength(4);

    const second = await api.evaluateAwards({ kind: "app-open" });
    expect(second.celebrated).toEqual([]);
    const after = await api.readActivity({ limit: 100 });
    expect(after.items.filter((item) => item.kind === "award")).toHaveLength(4);
  });

  it("writes a first evaluation that earns many awards at once", async () => {
    // Several days of different sessions, found together by one check: a
    // returning account's first evaluation. Ten or more awards and their log
    // entries go in one transaction, and the rules must accept all of it.
    const variety: Record<number, Record<string, unknown>> = {
      18: { planGiven: true },
      19: { place: "offline", mode: null, completionSource: "user", verdict: null, summary: null },
      20: { mode: "locked-in", offTaskNudges: 2 },
      21: { mode: "relaxed", durationMinutes: 90, workedMinutes: 90 },
      22: { mode: "focused" },
    };
    for (const [day, overrides] of Object.entries(variety)) {
      await seedFinishedSession(`s${day}`, {
        startedAt: new Date(`2026-11-${day}T05:00:00.000Z`),
        heartbeatAt: new Date(`2026-11-${day}T05:25:00.000Z`),
        endedAt: new Date(`2026-11-${day}T05:25:00.000Z`),
        ...overrides,
      });
    }
    const db = testEnv.authenticatedContext("alice").firestore();
    const api = createProgressApi({ store: storeFor(db, true), now: () => Date.now() });

    const first = await api.evaluateAwards({ kind: "app-open" });
    expect(first.celebrated.length).toBeGreaterThanOrEqual(10);
    const stored = (await api.readAwards()).filter((award) => award.earned);
    expect(stored.length).toBe(first.celebrated.length);
    const entries = await api.readActivity({ limit: 100 });
    expect(entries.items.filter((item) => item.kind === "award")).toHaveLength(
      first.celebrated.length,
    );

    const second = await api.evaluateAwards({ kind: "app-open" });
    expect(second.celebrated).toEqual([]);
  });

  it("earns a one-off award from a stored progress record, once", async () => {
    await seedFinishedSession("s-relaxed", { mode: "relaxed" });
    await seedFinishedSession("s-focused", { mode: "focused" });
    await seedFinishedSession("s-locked", { mode: "locked-in" });
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "users/alice/awards/try-them-all"), {
        id: "try-them-all",
        tier: null,
        progress: 2,
        earnedAt: null,
        seenAt: null,
      });
    });

    const db = testEnv.authenticatedContext("alice").firestore();
    const api = createProgressApi({ store: storeFor(db), now: () => Date.now() });
    const first = await api.evaluateAwards({ kind: "app-open" });
    expect(first.celebrated).toContainEqual({
      awardId: "try-them-all",
      title: "Try Them All",
      tier: null,
      change: "earned",
    });
    const earned = await getDoc(doc(db, "users/alice/awards/try-them-all"));
    expect(earned.get("progress")).toBe(3);
    expect(earned.get("earnedAt")).toBeTruthy();
    expect(earned.get("seenAt")).toBeNull();

    const second = await api.evaluateAwards({ kind: "app-open" });
    expect(second.celebrated).toEqual([]);
  });

  it("pages the log and marks unseen awards seen", async () => {
    await seedFinishedSession();
    const db = testEnv.authenticatedContext("alice").firestore();
    const api = createProgressApi({ store: storeFor(db), now: () => Date.now() });
    await api.evaluateAwards({ kind: "app-open" });

    const firstPage = await api.readActivity({ limit: 2 });
    expect(firstPage.items).toHaveLength(2);
    expect(firstPage.nextBefore).not.toBeNull();
    if (!firstPage.nextBefore) throw new Error("missing cursor");
    const secondPage = await api.readActivity({
      before: firstPage.nextBefore,
      limit: 2,
    });
    expect(secondPage.items.length).toBeGreaterThan(0);

    expect(await api.readUnseenAward()).not.toBeNull();
    await api.markAwardsSeen();
    expect(await api.readUnseenAward()).toBeNull();
  });

  it("reads finished sessions with their server times", async () => {
    await seedFinishedSession();
    const db = testEnv.authenticatedContext("alice").firestore();
    const sessions = await storeFor(db).readSessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({
      id: "s1",
      outcome: "completed",
      place: "on-screen",
      mode: "focused",
      durationMinutes: 25,
      workedMinutes: 25,
      startedAt: new Date("2026-11-20T09:00:00.000Z").getTime(),
      endedAt: new Date("2026-11-20T09:25:00.000Z").getTime(),
    });
  });
});
