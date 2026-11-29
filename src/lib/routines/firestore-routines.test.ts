import { describe, expect, it } from "vitest";
import { createFakeFirestore } from "../../../tests/support/fake-firestore";
import { changedEntryId, createdEntryId, missedEntryId, skipEntryId } from "./activity";
import { createRoutineApi } from "./api";
import {
  createFirestoreRoutineStore,
  routineData,
  routineFromData,
  timestampMillis,
} from "./firestore-routines";
import { occurrenceId } from "./occurrences";
import type { RoutineContent } from "./routine";
import { ALL_DAYS, type Schedule } from "./schedule";

const NOW = Date.parse("2026-11-30T08:00:00Z");

const choices: Schedule = {
  start: "2026-11-30",
  time: "09:00",
  unit: "day",
  every: 1,
  days: ALL_DAYS,
  monthBy: "date",
  end: { kind: "never" },
};

function content(overrides: Partial<RoutineContent> = {}): RoutineContent {
  return {
    name: "Morning reading",
    goal: "Read one chapter",
    where: "on-screen",
    mode: "focused",
    minutes: 25,
    keyNames: ["book"],
    schedule: {
      rule: "FREQ=DAILY",
      start: choices.start,
      time: choices.time,
      timeZone: "Europe/Berlin",
    },
    pinned: null,
    ...overrides,
  };
}

function setup(options: { onUnreadableRoutine?: (id: string, error: Error) => void } = {}) {
  const fake = createFakeFirestore({ now: () => NOW });
  const store = createFirestoreRoutineStore({
    sdk: fake.sdk,
    getDb: async () => fake.db,
    getUserId: () => "alice",
    ...options,
  });
  return { fake, store };
}

describe("the Firestore routines store", () => {
  it("creates, reads and updates a routine with server times", async () => {
    const { fake, store } = setup();
    await store.create("r1", content());

    expect(fake.read("users/alice/routines/r1")).toMatchObject({
      id: "r1",
      name: "Morning reading",
      schedule: { rule: "FREQ=DAILY", timeZone: "Europe/Berlin" },
    });
    const created = await store.get("r1");
    expect(created).toMatchObject({
      id: "r1",
      createdAt: NOW,
      updatedAt: null,
      deletedAt: null,
      pinned: null,
    });

    await store.update("r1", content({ name: "Evening reading" }));
    const updated = await store.get("r1");
    expect(updated?.name).toBe("Evening reading");
    expect(updated?.createdAt).toBe(NOW);
    expect(updated?.updatedAt).toBe(NOW);
  });

  it("soft-deletes without removing the record, and clears a pin without an edit", async () => {
    const { fake, store } = setup();
    await store.create("r1", content());
    const pinned = {
      occurrenceId: "r1_1796000400000",
      start: 1_796_000_400_000,
      ...content(),
    };
    await store.update("r1", content({ pinned }));
    const beforeClear = await store.get("r1");
    expect(beforeClear?.pinned?.occurrenceId).toBe("r1_1796000400000");

    await store.clearPin("r1");
    const cleared = await store.get("r1");
    expect(cleared?.pinned).toBeNull();
    expect(cleared?.updatedAt).toBe(beforeClear?.updatedAt ?? NOW);

    await store.softDelete("r1");
    expect((await store.get("r1"))?.deletedAt).toBe(NOW);
    expect(fake.read("users/alice/routines/r1")).toBeDefined();
  });

  it("writes each activity entry once and reads skips back", async () => {
    const { fake, store } = setup();
    const skip = {
      id: skipEntryId("r1", 1_796_000_400_000),
      kind: "routine-skipped" as const,
      routineId: "r1",
      routineName: "Morning reading",
      occurrenceId: "r1_1796000400000",
      occurrenceAt: 1_796_000_400_000,
    };
    expect(await store.logActivity([skip])).toEqual([skip.id]);
    expect(await store.logActivity([skip])).toEqual([]);
    expect(fake.read(`users/alice/activity/${skip.id}`)).toMatchObject({
      kind: "routine-skipped",
      occurrenceAt: 1_796_000_400_000,
    });
    expect(await store.skippedOccurrenceIds(["r1"])).toEqual(new Set(["r1_1796000400000"]));
    expect(await store.occurrenceMarks(["r1"])).toEqual([
      {
        routineId: "r1",
        kind: "routine-skipped",
        occurrenceId: "r1_1796000400000",
        occurrenceAt: 1_796_000_400_000,
      },
    ]);

    const created = {
      id: createdEntryId("r1"),
      kind: "routine-created" as const,
      routineId: "r1",
      routineName: "Morning reading",
      occurrenceId: null,
      occurrenceAt: null,
    };
    const changed = {
      id: changedEntryId("r1", NOW),
      kind: "routine-changed" as const,
      routineId: "r1",
      routineName: "Morning reading",
      occurrenceId: null,
      occurrenceAt: null,
    };
    const missed = {
      id: missedEntryId("r1", 1_796_000_400_000),
      kind: "routine-missed" as const,
      routineId: "r1",
      routineName: "Morning reading",
      occurrenceId: "r1_1796000400000",
      occurrenceAt: 1_796_000_400_000,
    };
    expect(await store.logActivity([created, changed, missed])).toEqual([
      created.id,
      changed.id,
      missed.id,
    ]);
    expect(timestampMillis(fake.read(`users/alice/activity/${created.id}`)?.at)).toBe(NOW);
  });

  it("finds joined occurrences among the sessions", async () => {
    const { fake, store } = setup();
    const ids = Array.from({ length: 12 }, (_, index) => `r1_${index}`);
    for (const id of ids.slice(0, 11)) {
      fake.seed(`users/alice/sessions/s${id}`, {
        routineOccurrenceId: id,
        status: "finished",
      });
    }
    fake.seed("users/alice/sessions/none", { routineOccurrenceId: null, status: "finished" });

    const joined = await store.joinedOccurrenceIds([...ids, "r1_missing"]);
    expect(joined).toEqual(new Set(ids.slice(0, 11)));
  });

  it("records the last visit with the server's time", async () => {
    const { store } = setup();
    expect(await store.getLastVisit()).toBeNull();
    await store.touchLastVisit();
    expect(await store.getLastVisit()).toBe(NOW);
  });

  it("reads a year of marks once, not once per routine and over the whole log", async () => {
    const { fake, store } = setup();
    const api = createRoutineApi({
      store,
      now: () => NOW,
      timeZone: "Europe/Berlin",
      joinWindowMinutes: 10,
    });
    const live = Array.from({ length: 5 }, (_, index) => `live${index + 1}`);
    const deleted = Array.from({ length: 9 }, (_, index) => `old${index + 1}`);
    for (const id of [...live, ...deleted]) await store.create(id, content());
    for (const id of deleted) await store.softDelete(id);

    // A year of misses for every routine, live and deleted. Only the live ones
    // are listed, so the read must be scoped to them.
    for (const routineId of [...live, ...deleted]) {
      for (let day = 0; day < 365; day++) {
        const start = NOW - day * 86_400_000;
        fake.seed(`users/alice/activity/miss_${routineId}_${start}`, {
          kind: "routine-missed",
          routineId,
          routineName: "Morning reading",
          occurrenceId: `${routineId}_${start}`,
          occurrenceAt: start,
          at: NOW,
        });
      }
    }

    fake.resetReads();
    const listings = await api.listRoutineListings();
    expect(listings).toHaveLength(5);
    // The 14 routine documents plus one year of marks for the 5 live routines;
    // the 9 deleted routines' marks are never read.
    expect(fake.reads()).toBeLessThanOrEqual(2_000);
  });

  it("reads only skips for upcoming, never a year of misses", async () => {
    const { fake, store } = setup();
    const api = createRoutineApi({
      store,
      now: () => NOW,
      timeZone: "Europe/Berlin",
      joinWindowMinutes: 10,
    });
    const live = Array.from({ length: 5 }, (_, index) => `live${index + 1}`);
    for (const id of live) await store.create(id, content());

    // A year of misses for every live routine. The dashboard's skip query must
    // not read any of them, even though it runs on every open.
    for (const routineId of live) {
      for (let day = 0; day < 365; day++) {
        const start = NOW - day * 86_400_000;
        fake.seed(`users/alice/activity/miss_${routineId}_${start}`, {
          kind: "routine-missed",
          routineId,
          routineName: "Morning reading",
          occurrenceId: occurrenceId(routineId, start),
          occurrenceAt: start,
          at: NOW,
        });
      }
    }
    const skippedStart = NOW + 86_400_000;
    fake.seed("users/alice/activity/skip_live", {
      kind: "routine-skipped",
      routineId: "live1",
      routineName: "Morning reading",
      occurrenceId: occurrenceId("live1", skippedStart),
      occurrenceAt: skippedStart,
      at: NOW,
    });
    fake.seed("users/alice/activity/skip_old", {
      kind: "routine-skipped",
      routineId: "old1",
      routineName: "Morning reading",
      occurrenceId: occurrenceId("old1", skippedStart),
      occurrenceAt: skippedStart,
      at: NOW,
    });

    fake.resetReads();
    const upcoming = await api.upcoming({ from: NOW, to: NOW + 7 * 86_400_000 });
    expect(upcoming.map((occurrence) => occurrence.id)).not.toContain(
      occurrenceId("live1", skippedStart),
    );
    // The 5 routine documents and the one live skip; the year of misses and the
    // deleted routine's skip are filtered in the query.
    expect(fake.reads()).toBeLessThanOrEqual(10);
  });

  it("reads only the skips when asking for the next start", async () => {
    const { fake, store } = setup();
    const api = createRoutineApi({
      store,
      now: () => NOW,
      timeZone: "Europe/Berlin",
      joinWindowMinutes: 10,
    });
    await store.create("r1", content());
    for (let day = 0; day < 365; day++) {
      const start = NOW - day * 86_400_000;
      fake.seed(`users/alice/activity/miss_r1_${start}`, {
        kind: "routine-missed",
        routineId: "r1",
        routineName: "Morning reading",
        occurrenceId: occurrenceId("r1", start),
        occurrenceAt: start,
        at: NOW,
      });
    }
    for (const start of [NOW, NOW + 86_400_000]) {
      fake.seed(`users/alice/activity/skip_${start}`, {
        kind: "routine-skipped",
        routineId: "r1",
        routineName: "Morning reading",
        occurrenceId: occurrenceId("r1", start),
        occurrenceAt: start,
        at: NOW,
      });
    }
    const routine = await store.get("r1");
    if (!routine) throw new Error("expected a routine");

    fake.resetReads();
    expect(await api.nextStart(routine)).toBe(NOW + 2 * 86_400_000);
    // Two skip documents, and no part of the year of misses.
    expect(fake.reads()).toBeLessThanOrEqual(5);
  });

  it("refuses to write a routine outside the stored shape", async () => {
    const { store } = setup();
    await expect(store.create("r1", content({ minutes: 0 }))).rejects.toThrow();
  });

  it("skips and reports a corrupt routine instead of failing every list", async () => {
    const reported: string[] = [];
    const { fake, store } = setup({
      onUnreadableRoutine: (id) => {
        reported.push(id);
      },
    });
    await store.create("good", content());

    const stored = { ...content(), id: "bad", createdAt: NOW, updatedAt: null, deletedAt: null };
    fake.seed("users/alice/routines/bad-zone", {
      ...stored,
      schedule: { ...content().schedule, timeZone: "Mars/Olympus" },
    });
    fake.seed("users/alice/routines/bad-rule", {
      ...stored,
      schedule: { ...content().schedule, rule: "LOL" },
    });

    expect((await store.list()).map((routine) => routine.id)).toEqual(["good"]);
    expect(reported.sort()).toEqual(["bad-rule", "bad-zone"]);
  });
});

describe("the stored routine document", () => {
  it("maps to the domain shape and back", async () => {
    const { fake, store } = setup();
    await store.create("r1", content());
    const data = fake.read("users/alice/routines/r1");
    if (!data) throw new Error("expected a stored routine");
    const parsed = routineFromData("r1", data);
    expect(parsed).toMatchObject({
      id: "r1",
      name: "Morning reading",
      createdAt: NOW,
    });
    expect(routineData(parsed)).toMatchObject({
      name: "Morning reading",
      schedule: { rule: "FREQ=DAILY" },
      pinned: null,
    });
  });

  it("says which document is unreadable instead of throwing something vague", () => {
    expect(() => routineFromData("broken", { name: "x" })).toThrow(/routine broken/i);
  });
});
