import { describe, expect, it } from "vitest";
import { createFakeRoutineApi, type FakeRoutineApiOptions } from "#test/routines-fakes";
import {
  OccurrenceNotScheduledError,
  RoutineDeletedError,
  RoutineNotFoundError,
  RoutineTooLongError,
  SkipNotAllowedError,
} from "./api";
import { buildIcs } from "./calendar";
import { occurrencesIn, ruleStarts } from "./occurrences";
import type { RoutineSaveInput } from "./routine";
import { ALL_DAYS, type Schedule } from "./schedule";

const MINUTE = 60_000;
const at = (iso: string) => Date.parse(iso);

/** Monday 30 November 2026, 09:00 in Berlin (08:00 UTC). */
const MONDAY_9 = at("2026-11-30T08:00:00Z");

const daily: Schedule = {
  start: "2026-11-30",
  time: "09:00",
  unit: "day",
  every: 1,
  days: ALL_DAYS,
  monthBy: "date",
  end: { kind: "never" },
};

function draft(overrides: Partial<RoutineSaveInput> = {}): RoutineSaveInput {
  return {
    goal: "Read one chapter",
    where: "on-screen",
    mode: "focused",
    minutes: 25,
    keyNames: ["book"],
    schedule: daily,
    ...overrides,
  };
}

function setup(start = at("2026-11-30T07:55:00Z"), options: Partial<FakeRoutineApiOptions> = {}) {
  let now = start;
  const api = createFakeRoutineApi({
    now: () => now,
    newId: (() => {
      let next = 1;
      return () => `routine-${next++}`;
    })(),
    ...options,
  });
  return {
    api,
    store: api.store,
    setNow(value: number) {
      now = value;
    },
    advance(ms: number) {
      now += ms;
    },
  };
}

describe("saving a routine (PRD 9.11)", () => {
  it("fills a blank name from the goal and stores the rule and the recorded zone", async () => {
    const { api, store } = setup();
    const saved = await api.saveRoutine(draft());

    expect(saved.id).toBe("routine-1");
    expect(saved.name).toBe("Read one chapter");
    expect(saved.schedule).toEqual({
      rule: "FREQ=DAILY",
      start: "2026-11-30",
      time: "09:00",
      timeZone: "Europe/Berlin",
    });
    expect(saved.createdAt).toBe(at("2026-11-30T07:55:00Z"));
    expect(saved.updatedAt).toBeNull();
    expect(saved.deletedAt).toBeNull();
    expect(store.activity).toMatchObject([
      { kind: "routine-created", routineId: "routine-1", routineName: "Read one chapter" },
    ]);
  });

  it("keeps a typed name, and an offline routine without mode or key names", async () => {
    const { api } = setup();
    const saved = await api.saveRoutine(
      draft({ name: "Evening pages", where: "offline", mode: "focused", keyNames: ["book"] }),
    );
    expect(saved.name).toBe("Evening pages");
    expect(saved.mode).toBeNull();
    expect(saved.keyNames).toEqual([]);
  });

  it("refuses a routine longer than the developer setting", async () => {
    const { api } = setup(at("2026-11-30T07:55:00Z"), { maxSessionMinutes: 60 });
    await expect(api.saveRoutine(draft({ minutes: 61 }))).rejects.toBeInstanceOf(
      RoutineTooLongError,
    );
  });
});

describe("the first occurrence and the join window (PRD 9.11 acceptance)", () => {
  it("shows tomorrow's occurrence for a routine created at 9:05 for daily 9:00", async () => {
    const { api } = setup(at("2026-11-30T08:05:00Z"));
    const saved = await api.saveRoutine(draft());
    expect(await api.nextStart(saved)).toBe(at("2026-12-01T08:00:00Z"));
    const upcoming = await api.upcoming({
      from: at("2026-11-30T08:05:00Z"),
      to: at("2026-12-01T12:00:00Z"),
    });
    expect(upcoming.map((occurrence) => occurrence.start)).toEqual([at("2026-12-01T08:00:00Z")]);
    expect((await api.catchUpMissed()).map((occurrence) => occurrence.start)).toEqual([]);
  });

  it("seeds a counted routine at the first occurrence after creation", async () => {
    const { api } = setup(at("2026-11-30T08:05:00Z")); // 09:05 Berlin
    const saved = await api.saveRoutine(
      draft({ schedule: { ...daily, end: { kind: "after", count: 3 } } }),
    );

    // The editor seeded 30 Nov, but its 09:00 had passed at 09:05. Counting
    // from that day would give the user two of the three they asked for.
    expect(saved.schedule.start).toBe("2026-12-01");
    expect(
      occurrencesIn(
        saved,
        { from: saved.createdAt, to: at("2026-12-10T00:00:00Z") },
        { now: saved.createdAt, joinWindowMinutes: 10 },
      ).map((occurrence) => occurrence.start),
    ).toEqual([at("2026-12-01T08:00:00Z"), at("2026-12-02T08:00:00Z"), at("2026-12-03T08:00:00Z")]);
  });

  it("cannot skip once the start has passed, and cannot join before it", async () => {
    const { api, setNow } = setup();
    await api.saveRoutine(draft());
    const [first] = await api.upcoming({
      from: at("2026-11-30T07:55:00Z"),
      to: at("2026-11-30T09:00:00Z"),
    });
    expect(first).toBeDefined();
    if (!first) return;

    expect(api.canJoin(first, MONDAY_9 - 1)).toBe(false);
    expect(api.canJoin(first, MONDAY_9)).toBe(true);

    setNow(MONDAY_9 + MINUTE);
    await expect(api.skip(first)).rejects.toBeInstanceOf(SkipNotAllowedError);
    expect(api.canJoin(first, MONDAY_9 + 10 * MINUTE)).toBe(false);
  });

  it("logs a skip once, before the start, and drops the occurrence from upcoming", async () => {
    const { api, store } = setup(at("2026-11-30T07:55:00Z"));
    await api.saveRoutine(draft());
    const [first] = await api.upcoming({
      from: at("2026-11-30T07:55:00Z"),
      to: at("2026-12-01T12:00:00Z"),
    });
    if (!first) throw new Error("expected an occurrence");

    await api.skip(first);
    await api.skip(first);
    expect(store.activity.filter((entry) => entry.kind === "routine-skipped")).toHaveLength(1);
    expect(store.activity.find((entry) => entry.kind === "routine-skipped")).toMatchObject({
      occurrenceId: first.id,
      occurrenceAt: MONDAY_9,
      routineName: "Read one chapter",
    });

    const upcoming = await api.upcoming({
      from: at("2026-11-30T07:55:00Z"),
      to: at("2026-12-01T12:00:00Z"),
    });
    expect(upcoming.map((occurrence) => occurrence.start)).not.toContain(MONDAY_9);
  });

  it("hides an occurrence that was joined", async () => {
    const { api, store } = setup(at("2026-11-30T07:55:00Z"));
    await api.saveRoutine(draft());
    const [first] = await api.upcoming({
      from: at("2026-11-30T07:55:00Z"),
      to: at("2026-11-30T09:00:00Z"),
    });
    if (!first) throw new Error("expected an occurrence");
    store.joined.add(first.id);
    expect(
      await api.upcoming({
        from: at("2026-11-30T07:55:00Z"),
        to: at("2026-11-30T09:00:00Z"),
      }),
    ).toEqual([]);
  });
});

describe("editing (PRD 9.11)", () => {
  it("pins the occurrence in the window and applies the edit from the next one", async () => {
    const { api, store, setNow } = setup(at("2026-11-30T07:55:00Z"));
    const created = await api.saveRoutine(draft({ name: "Morning reading" }));

    setNow(at("2026-11-30T08:05:00Z"));
    const edited = await api.saveRoutine(draft({ name: "New reading", minutes: 45 }), created.id);
    expect(edited.name).toBe("New reading");
    expect(edited.updatedAt).toBe(at("2026-11-30T08:05:00Z"));
    expect(edited.pinned).toMatchObject({ name: "Morning reading", minutes: 25 });

    const upcoming = await api.upcoming({
      from: at("2026-11-30T08:05:00Z"),
      to: at("2026-12-01T12:00:00Z"),
    });
    expect(upcoming[0]).toMatchObject({
      name: "Morning reading",
      minutes: 25,
      state: "due",
      start: MONDAY_9,
    });
    expect(upcoming[1]).toMatchObject({
      name: "New reading",
      minutes: 45,
      start: at("2026-12-01T08:00:00Z"),
    });

    // One "changed" entry, not a fresh "created".
    expect(store.activity.filter((entry) => entry.kind === "routine-changed")).toHaveLength(1);
  });

  it("drops the pin when the window has closed and the new rule has no due occurrence", async () => {
    const { api, setNow } = setup(at("2026-11-30T07:55:00Z"));
    const created = await api.saveRoutine(draft({ name: "Morning reading" }));
    setNow(at("2026-11-30T08:20:00Z"));
    const edited = await api.saveRoutine(draft({ name: "New reading" }), created.id);
    expect(edited.pinned).toBeNull();
  });

  it("keeps a counted routine's start, end and calendar when only the goal changes", async () => {
    const { api, setNow } = setup(at("2026-11-30T07:55:00Z")); // 08:55 Berlin
    const counted: Schedule = { ...daily, end: { kind: "after", count: 5 } };
    const created = await api.saveRoutine(draft({ name: "Morning reading", schedule: counted }));
    expect(created.schedule.start).toBe("2026-11-30");
    const calendar = buildIcs({
      id: created.id,
      name: created.name,
      minutes: created.minutes,
      schedule: created.schedule,
    });

    // Three occurrences have happened (30 Nov, 1 and 2 Dec) when the goal
    // changes and the schedule stays as it was.
    setNow(at("2026-12-02T12:00:00Z")); // 13:00 Berlin
    const edited = await api.saveRoutine(
      draft({ name: "Morning reading", goal: "Read two chapters", schedule: counted }),
      created.id,
    );

    // An edit must not restart the count: still five occurrences, ending on
    // 4 Dec, and the calendar the user already exported keeps its end date.
    expect(edited.schedule.start).toBe("2026-11-30");
    expect(edited.schedule.rule).toContain("COUNT=5");
    expect(
      ruleStarts(edited.schedule, { from: created.createdAt, to: at("2027-01-01T00:00:00Z") }),
    ).toEqual([
      at("2026-11-30T08:00:00Z"),
      at("2026-12-01T08:00:00Z"),
      at("2026-12-02T08:00:00Z"),
      at("2026-12-03T08:00:00Z"),
      at("2026-12-04T08:00:00Z"),
    ]);
    // The calendar's start and rule (its COUNT) are unchanged. The rest of the
    // file carries a DTSTAMP of when it was built, so only these lines compare.
    const scheduleLines = (file: string) =>
      file.split("\r\n").filter((line) => line.startsWith("DTSTART") || line.startsWith("RRULE"));
    expect(
      scheduleLines(
        buildIcs({
          id: edited.id,
          name: edited.name,
          minutes: edited.minutes,
          schedule: edited.schedule,
        }),
      ),
    ).toEqual(scheduleLines(calendar));
  });
});

describe("deleting (PRD 9.11)", () => {
  it("soft-deletes, keeps the entries and removes upcoming occurrences", async () => {
    const { api, store } = setup();
    const saved = await api.saveRoutine(draft());
    await api.deleteRoutine(saved.id);
    await api.deleteRoutine(saved.id);

    expect(await api.listRoutines()).toEqual([]);
    expect(store.routines.get(saved.id)?.deletedAt).toBe(at("2026-11-30T07:55:00Z"));
    expect(store.activity.filter((entry) => entry.kind === "routine-deleted")).toHaveLength(1);
    expect(
      await api.upcoming({ from: at("2026-11-30T07:55:00Z"), to: at("2026-12-08T00:00:00Z") }),
    ).toEqual([]);
  });
});

describe("catching up before an edit or a delete (PRD 9.11)", () => {
  const owed = [at("2026-11-27T06:00:00Z"), at("2026-11-28T06:00:00Z"), at("2026-11-29T06:00:00Z")];

  it("logs the misses an edit would otherwise move past", async () => {
    const { api, store, setNow } = setup(at("2026-11-26T05:55:00Z"));
    const saved = await api.saveRoutine(
      draft({ schedule: { ...daily, start: "2026-11-26", time: "07:00" } }),
    );
    store.lastVisit = at("2026-11-26T12:00:00Z");
    setNow(at("2026-11-29T12:00:00Z"));
    expect(store.activity.filter((entry) => entry.kind === "routine-missed")).toHaveLength(0);

    await api.saveRoutine(
      draft({
        name: "Evening reading",
        schedule: { ...daily, start: "2026-11-26", time: "07:00" },
      }),
      saved.id,
    );

    // An edit moves activeFrom to updatedAt; without the catch-up these three
    // closed occurrences would be unreachable for ever.
    expect(
      store.activity
        .filter((entry) => entry.kind === "routine-missed")
        .map((entry) => entry.occurrenceAt),
    ).toEqual(owed);
  });

  it("logs the misses a delete would otherwise hide", async () => {
    const { api, store, setNow } = setup(at("2026-11-26T05:55:00Z"));
    const saved = await api.saveRoutine(
      draft({ schedule: { ...daily, start: "2026-11-26", time: "07:00" } }),
    );
    store.lastVisit = at("2026-11-26T12:00:00Z");
    setNow(at("2026-11-29T12:00:00Z"));

    await api.deleteRoutine(saved.id);

    // A deleted routine returns no misses from then on.
    expect(
      store.activity
        .filter((entry) => entry.kind === "routine-missed")
        .map((entry) => entry.occurrenceAt),
    ).toEqual(owed);
  });
});

describe("catching up missed occurrences (PRD 9.11 acceptance)", () => {
  it("logs the three misses after three days away, once each", async () => {
    const { api, store, setNow } = setup(at("2026-11-26T05:55:00Z")); // 06:55 Berlin
    await api.saveRoutine(draft({ schedule: { ...daily, start: "2026-11-26", time: "07:00" } }));

    // The last visit was after the 26th's window had closed.
    store.lastVisit = at("2026-11-26T12:00:00Z");
    setNow(at("2026-11-29T12:00:00Z"));

    const missed = await api.catchUpMissed();
    expect(missed.map((occurrence) => occurrence.start)).toEqual([
      at("2026-11-27T06:00:00Z"),
      at("2026-11-28T06:00:00Z"),
      at("2026-11-29T06:00:00Z"),
    ]);
    expect(missed.map((occurrence) => occurrence.name)).toEqual([
      "Read one chapter",
      "Read one chapter",
      "Read one chapter",
    ]);
    expect(store.activity.filter((entry) => entry.kind === "routine-missed")).toHaveLength(3);
    expect(store.lastVisit).toBe(at("2026-11-29T12:00:00Z"));

    expect(await api.catchUpMissed()).toEqual([]);
    expect(store.activity.filter((entry) => entry.kind === "routine-missed")).toHaveLength(3);
  });

  it("does not miss a skipped or joined occurrence", async () => {
    const { api, store, setNow } = setup(at("2026-11-26T05:55:00Z"));
    await api.saveRoutine(draft({ schedule: { ...daily, start: "2026-11-26", time: "07:00" } }));
    store.lastVisit = at("2026-11-26T12:00:00Z");

    // Skip the 27th the day before, and mark the 28th as joined.
    setNow(at("2026-11-26T12:00:00Z"));
    const skippedStart = at("2026-11-27T06:00:00Z");
    await api.skip({
      id: `routine-1_${skippedStart}`,
      routineId: "routine-1",
      name: "Read one chapter",
      start: skippedStart,
    });
    store.joined.add(`routine-1_${at("2026-11-28T06:00:00Z")}`); // the 28th

    setNow(at("2026-11-29T12:00:00Z"));
    const missed = await api.catchUpMissed();
    expect(missed.map((occurrence) => occurrence.start)).toEqual([at("2026-11-29T06:00:00Z")]);
  });

  it("logs the pinned occurrence as missed and clears the expired pin", async () => {
    const { api, store, setNow } = setup(at("2026-11-30T07:55:00Z"));
    const created = await api.saveRoutine(draft({ name: "Morning reading" }));
    setNow(at("2026-11-30T08:05:00Z"));
    await api.saveRoutine(draft({ name: "New reading", minutes: 45 }), created.id);
    expect(store.routines.get(created.id)?.pinned?.name).toBe("Morning reading");

    setNow(at("2026-11-30T08:20:00Z"));
    const missed = await api.catchUpMissed();
    expect(missed.map((occurrence) => occurrence.name)).toEqual(["Morning reading"]);
    expect(store.routines.get(created.id)?.pinned).toBeNull();
    expect(store.lastVisit).toBe(at("2026-11-30T08:20:00Z"));
  });

  it("counts from the routine's creation on a first visit", async () => {
    const { api, setNow } = setup(at("2026-11-27T05:55:00Z"));
    await api.saveRoutine(draft({ schedule: { ...daily, start: "2026-11-27", time: "07:00" } }));
    setNow(at("2026-11-29T12:00:00Z"));
    const missed = await api.catchUpMissed();
    expect(missed.map((occurrence) => occurrence.start)).toEqual([
      at("2026-11-27T06:00:00Z"),
      at("2026-11-28T06:00:00Z"),
      at("2026-11-29T06:00:00Z"),
    ]);
  });

  it("returns only what it created, so two tabs do not both report a miss", async () => {
    const { api, store, setNow } = setup(at("2026-11-26T05:55:00Z"));
    await api.saveRoutine(draft({ schedule: { ...daily, start: "2026-11-26", time: "07:00" } }));
    store.lastVisit = at("2026-11-26T12:00:00Z");
    setNow(at("2026-11-29T12:00:00Z"));

    expect(await api.catchUpMissed()).toHaveLength(3);
    // The other tab has not written its visit yet, so it still sees the old one.
    store.lastVisit = at("2026-11-26T12:00:00Z");
    expect(await api.catchUpMissed()).toEqual([]);
    expect(store.activity.filter((entry) => entry.kind === "routine-missed")).toHaveLength(3);
  });

  it("does not record a visit when nothing was due", async () => {
    const { api, store } = setup(at("2026-11-30T07:55:00Z")); // 08:55 Berlin
    await api.saveRoutine(draft()); // daily 09:00, first occurrence today
    const lastVisit = at("2026-11-29T12:00:00Z");
    store.lastVisit = lastVisit;

    // Today's window has not closed yet, so the watcher's idle check must not
    // write anything.
    expect(await api.catchUpMissed()).toEqual([]);
    expect(store.lastVisit).toBe(lastVisit);
  });

  it("records the visit when the due occurrences were all joined", async () => {
    const { api, store, setNow } = setup(at("2026-11-26T05:55:00Z"));
    await api.saveRoutine(draft({ schedule: { ...daily, start: "2026-11-26", time: "07:00" } }));
    store.lastVisit = at("2026-11-26T12:00:00Z");
    setNow(at("2026-11-29T12:00:00Z"));
    for (const day of [27, 28, 29]) {
      store.joined.add(`routine-1_${at(`2026-11-${day}T06:00:00Z`)}`);
    }

    // Nothing new is logged, but the catch-up did look at three closed
    // windows; the visit moves so the next check does not look back further.
    expect(await api.catchUpMissed()).toEqual([]);
    expect(store.lastVisit).toBe(at("2026-11-29T12:00:00Z"));
  });

  it("looks back before a visit the server stamped after this clock", async () => {
    const { api, store, setNow } = setup(at("2026-11-26T05:55:00Z"));
    await api.saveRoutine(draft({ schedule: { ...daily, start: "2026-11-26", time: "12:51" } }));
    setNow(at("2026-11-29T12:10:00Z"));
    // 12:51 Berlin is 11:51 UTC; its window closed at 12:01, but the queued
    // last-visit write landed at 12:05.
    store.lastVisit = at("2026-11-29T12:05:00Z");

    const missed = await api.catchUpMissed();
    expect(missed.map((occurrence) => occurrence.start)).toEqual([at("2026-11-29T11:51:00Z")]);
  });
});

describe("the routines page's next and last (PRD 9.11)", () => {
  it("moves next past a skipped occurrence", async () => {
    const { api } = setup(at("2026-11-30T07:55:00Z"));
    const saved = await api.saveRoutine(draft({ name: "Morning reading" }));
    expect(await api.nextStart(saved)).toBe(MONDAY_9);

    await api.skip({
      id: `routine-1_${MONDAY_9}`,
      routineId: saved.id,
      name: saved.name,
      start: MONDAY_9,
    });
    expect(await api.nextStart(saved)).toBe(at("2026-12-01T08:00:00Z"));
  });

  it("lists the next occurrence with the last missed one before it", async () => {
    const { api, store, setNow } = setup(at("2026-11-26T05:55:00Z"));
    await api.saveRoutine(draft({ schedule: { ...daily, start: "2026-11-26", time: "07:00" } }));
    store.lastVisit = at("2026-11-26T12:00:00Z");
    setNow(at("2026-11-29T12:00:00Z"));
    await api.catchUpMissed();

    const [listing] = await api.listRoutineListings();
    expect(listing?.next?.start).toBe(at("2026-11-30T06:00:00Z"));
    expect(listing?.last).toEqual({
      kind: "routine-missed",
      occurrenceId: `routine-1_${at("2026-11-29T06:00:00Z")}`,
      start: at("2026-11-29T06:00:00Z"),
    });
  });

  it("moves next past an occurrence a session was already started for", async () => {
    const { api, store } = setup(at("2026-11-30T07:55:00Z"));
    const saved = await api.saveRoutine(draft({ name: "Morning reading" }));
    store.joined.add(`routine-1_${MONDAY_9}`);

    const [listing] = await api.listRoutineListings();
    expect(listing?.next?.start).toBe(at("2026-12-01T08:00:00Z"));
    expect(listing?.last).toBeNull();
    expect(await api.nextStart(saved)).toBe(at("2026-12-01T08:00:00Z"));

    // The dashboard hides the same occurrence, so the page and it agree.
    const upcoming = await api.upcoming({
      from: at("2026-11-30T07:55:00Z"),
      to: at("2026-12-01T12:00:00Z"),
    });
    expect(upcoming.map((occurrence) => occurrence.start)).toEqual([at("2026-12-01T08:00:00Z")]);
  });

  it("does not show an older miss when the occurrence before next was joined", async () => {
    const { api, store, setNow } = setup(at("2026-11-26T05:55:00Z"));
    await api.saveRoutine(draft({ schedule: { ...daily, start: "2026-11-26", time: "07:00" } }));
    store.lastVisit = at("2026-11-26T12:00:00Z");

    // Catch up through Monday; Tuesday is then joined, so Wednesday's listing
    // must not still show Monday's miss under it.
    setNow(at("2026-11-30T20:00:00Z"));
    expect(await api.catchUpMissed()).toHaveLength(4);
    store.joined.add(`routine-1_${at("2026-12-01T06:00:00Z")}`);

    setNow(at("2026-12-02T05:00:00Z"));
    const [listing] = await api.listRoutineListings();
    expect(listing?.next?.start).toBe(at("2026-12-02T06:00:00Z"));
    expect(listing?.last).toBeNull();
  });

  it("shows the skipped next occurrence as the last line and moves past it", async () => {
    const { api } = setup(at("2026-11-30T07:55:00Z"));
    const saved = await api.saveRoutine(draft({ name: "Morning reading" }));
    await api.skip({
      id: `routine-1_${MONDAY_9}`,
      routineId: saved.id,
      name: saved.name,
      start: MONDAY_9,
    });

    const [listing] = await api.listRoutineListings();
    expect(listing?.next?.start).toBe(at("2026-12-01T08:00:00Z"));
    expect(listing?.last).toEqual({
      kind: "routine-skipped",
      occurrenceId: `routine-1_${MONDAY_9}`,
      start: MONDAY_9,
    });
  });
});

describe("validating a skip (PRD 9.11)", () => {
  it("refuses a routine that is missing or deleted", async () => {
    const { api, store } = setup(at("2026-11-30T07:55:00Z"));
    const saved = await api.saveRoutine(draft({ name: "Morning reading" }));
    const occurrence = {
      id: `routine-1_${MONDAY_9}`,
      routineId: saved.id,
      name: saved.name,
      start: MONDAY_9,
    };

    await expect(api.skip({ ...occurrence, routineId: "missing" })).rejects.toBeInstanceOf(
      RoutineNotFoundError,
    );
    await api.deleteRoutine(saved.id);
    await expect(api.skip(occurrence)).rejects.toBeInstanceOf(RoutineDeletedError);
    expect(store.activity.filter((entry) => entry.kind === "routine-skipped")).toHaveLength(0);
  });

  it("refuses a start the routine never had, or an id that doesn't match", async () => {
    const { api, store } = setup(at("2026-11-30T07:55:00Z"));
    const saved = await api.saveRoutine(draft({ name: "Morning reading" }));
    const notAnOccurrence = MONDAY_9 + 30 * MINUTE;

    await expect(
      api.skip({
        id: `routine-1_${notAnOccurrence}`,
        routineId: saved.id,
        name: saved.name,
        start: notAnOccurrence,
      }),
    ).rejects.toBeInstanceOf(OccurrenceNotScheduledError);

    await expect(
      api.skip({
        id: "routine-1_0",
        routineId: saved.id,
        name: saved.name,
        start: MONDAY_9,
      }),
    ).rejects.toBeInstanceOf(OccurrenceNotScheduledError);
    expect(store.activity.filter((entry) => entry.kind === "routine-skipped")).toHaveLength(0);
  });
});
