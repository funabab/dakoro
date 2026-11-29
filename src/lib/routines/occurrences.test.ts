import { describe, expect, it } from "vitest";
import {
  canJoin,
  canSkip,
  missedOccurrences,
  nextStart,
  occurrenceAt,
  occurrenceId,
  occurrenceStarts,
  occurrencesIn,
  ruleStarts,
} from "./occurrences";
import type { Routine, RoutineSetup } from "./routine";

const ZONE = "Europe/Berlin";
const JOIN = 10;
const MINUTE = 60_000;

/** Monday 30 November 2026, 09:00 in Berlin (08:00 UTC). */
const MONDAY_9 = Date.parse("2026-11-30T08:00:00Z");

const setup: RoutineSetup = {
  name: "Morning reading",
  goal: "Read one chapter",
  where: "on-screen",
  mode: "focused",
  minutes: 25,
  keyNames: ["book"],
};

function routine(overrides: Partial<Routine> = {}): Routine {
  return {
    id: "routine-1",
    ...setup,
    schedule: {
      rule: "FREQ=DAILY",
      start: "2026-11-30",
      time: "09:00",
      timeZone: ZONE,
    },
    createdAt: Date.parse("2026-11-01T08:00:00Z"),
    updatedAt: null,
    deletedAt: null,
    pinned: null,
    ...overrides,
  };
}

function at(iso: string): number {
  return Date.parse(iso);
}

describe("the first occurrence (PRD 9.11)", () => {
  it("counts today when the routine is created before today's start", () => {
    const created = at("2026-11-30T07:55:00Z"); // 08:55 in Berlin
    expect(nextStart(routine({ createdAt: created }), created, JOIN)).toBe(MONDAY_9);
  });

  it("skips to tomorrow when created after today's start, even in the window", () => {
    const created = at("2026-11-30T08:05:00Z"); // 09:05 in Berlin, inside 09:00-09:10
    expect(nextStart(routine({ createdAt: created }), created, JOIN)).toBe(
      at("2026-12-01T08:00:00Z"),
    );
    expect(
      occurrencesIn(
        routine({ createdAt: created }),
        { from: created, to: created + 86_400_000 },
        { now: created, joinWindowMinutes: JOIN },
      ).map((occurrence) => occurrence.start),
    ).toEqual([at("2026-12-01T08:00:00Z")]);
  });

  it("keeps a due occurrence as the next start while its window is open", () => {
    const created = at("2026-11-30T07:50:00Z"); // 08:50 in Berlin
    expect(nextStart(routine({ createdAt: created }), at("2026-11-30T08:05:00Z"), JOIN)).toBe(
      MONDAY_9,
    );
    // Once the window closes, the next start is tomorrow's.
    expect(nextStart(routine({ createdAt: created }), MONDAY_9 + 10 * MINUTE, JOIN)).toBe(
      at("2026-12-01T08:00:00Z"),
    );
  });

  it("finds the next Monday or Thursday and stops after the last one", () => {
    const twice = routine({
      schedule: {
        rule: "FREQ=WEEKLY;BYDAY=MO,TH",
        start: "2026-11-30",
        time: "07:00",
        timeZone: ZONE,
      },
      createdAt: at("2026-11-01T00:00:00Z"),
    });
    expect(nextStart(twice, at("2026-11-29T12:00:00Z"), JOIN)).toBe(at("2026-11-30T06:00:00Z"));
    const ended = routine({
      schedule: {
        rule: "FREQ=DAILY;COUNT=1",
        start: "2026-11-30",
        time: "09:00",
        timeZone: ZONE,
      },
    });
    expect(nextStart(ended, at("2026-12-01T12:00:00Z"), JOIN)).toBeNull();
  });

  it("passes over an occurrence the user skipped", () => {
    expect(nextStart(routine(), MONDAY_9 - MINUTE, JOIN, new Set([MONDAY_9]))).toBe(
      at("2026-12-01T08:00:00Z"),
    );
    // A due occurrence that was skipped leaves the one after it.
    expect(nextStart(routine(), MONDAY_9 + MINUTE, JOIN, new Set([MONDAY_9]))).toBe(
      at("2026-12-01T08:00:00Z"),
    );
  });
});

describe("long ranges (PRD 9.11)", () => {
  it("keeps the newest starts under the cap, not the oldest", () => {
    const daily = routine({
      createdAt: at("2026-11-01T00:00:00Z"),
      schedule: {
        rule: "FREQ=DAILY",
        start: "2026-11-01",
        time: "09:00",
        timeZone: ZONE,
      },
    });
    const starts = ruleStarts(
      daily.schedule,
      { from: at("2026-11-01T00:00:00Z"), to: at("2026-11-06T23:59:00Z") },
      3,
    );
    expect(starts).toEqual([
      at("2026-11-04T08:00:00Z"),
      at("2026-11-05T08:00:00Z"),
      at("2026-11-06T08:00:00Z"),
    ]);
  });

  it("never drops a miss to catch-up's cap", () => {
    const daily = routine({
      createdAt: at("2023-01-01T00:00:00Z"),
      schedule: { rule: "FREQ=DAILY", start: "2023-01-01", time: "09:00", timeZone: ZONE },
    });
    const missed = missedOccurrences(daily, {
      since: at("2023-01-01T12:00:00Z"),
      now: at("2026-01-01T00:00:00Z"),
      joinWindowMinutes: JOIN,
    });
    expect(missed.length).toBeGreaterThan(1000);
    expect(missed.at(-1)?.start).toBe(at("2025-12-31T08:00:00Z"));
  });
});

describe("the join window (PRD 9.11)", () => {
  const occurrence = occurrenceAt(routine(), MONDAY_9, {
    now: MONDAY_9 - MINUTE,
    joinWindowMinutes: JOIN,
  });

  it("opens at the start and closes ten minutes later", () => {
    expect(occurrence.joinUntil).toBe(MONDAY_9 + 10 * MINUTE);
    expect(canJoin(occurrence, MONDAY_9 - 1)).toBe(false);
    expect(canJoin(occurrence, MONDAY_9)).toBe(true);
    expect(canJoin(occurrence, MONDAY_9 + 10 * MINUTE - 1)).toBe(true);
    expect(canJoin(occurrence, MONDAY_9 + 10 * MINUTE)).toBe(false);
  });

  it("can be skipped only before the start", () => {
    expect(canSkip(occurrence.start, MONDAY_9 - 1)).toBe(true);
    expect(canSkip(occurrence.start, MONDAY_9)).toBe(false);
    expect(canSkip(occurrence.start, MONDAY_9 + MINUTE)).toBe(false);
  });

  it("names the three states", () => {
    const stateAt = (now: number) =>
      occurrenceAt(routine(), MONDAY_9, { now, joinWindowMinutes: JOIN }).state;
    expect(stateAt(MONDAY_9 - 1)).toBe("upcoming");
    expect(stateAt(MONDAY_9)).toBe("due");
    expect(stateAt(MONDAY_9 + 9 * MINUTE)).toBe("due");
    expect(stateAt(MONDAY_9 + 10 * MINUTE)).toBe("closed");
  });
});

describe("missed occurrences (PRD 9.11)", () => {
  it("logs the three misses after three days away, at their scheduled starts", () => {
    const daily = routine({
      createdAt: at("2026-11-26T06:00:00Z"), // 07:00 in Berlin
      schedule: { rule: "FREQ=DAILY", start: "2026-11-26", time: "07:00", timeZone: ZONE },
    });
    const missed = missedOccurrences(daily, {
      since: at("2026-11-26T12:00:00Z"),
      now: at("2026-11-29T12:00:00Z"),
      joinWindowMinutes: JOIN,
    });
    expect(missed.map((occurrence) => occurrence.start)).toEqual([
      at("2026-11-27T06:00:00Z"),
      at("2026-11-28T06:00:00Z"),
      at("2026-11-29T06:00:00Z"),
    ]);
    expect(missed[0]?.name).toBe("Morning reading");
    expect(missed[0]?.state).toBe("closed");
  });

  it("counts an occurrence whose window closed after the last visit", () => {
    // Last visit at 09:05, inside the window that closes at 09:10.
    const missed = missedOccurrences(routine(), {
      since: at("2026-11-30T08:05:00Z"),
      now: at("2026-11-30T08:11:00Z"),
      joinWindowMinutes: JOIN,
    });
    expect(missed.map((occurrence) => occurrence.start)).toEqual([MONDAY_9]);
  });

  it("never logs an occurrence that started before the routine existed", () => {
    const created = at("2026-11-30T08:05:00Z"); // after today's 09:00 start
    const missed = missedOccurrences(routine({ createdAt: created }), {
      since: null,
      now: at("2026-11-30T23:00:00Z"),
      joinWindowMinutes: JOIN,
    });
    expect(missed).toEqual([]);
  });

  it("counts from creation on a first visit", () => {
    const daily = routine({
      createdAt: at("2026-11-26T06:00:00Z"),
      schedule: { rule: "FREQ=DAILY", start: "2026-11-26", time: "07:00", timeZone: ZONE },
    });
    const missed = missedOccurrences(daily, {
      since: null,
      now: at("2026-11-28T12:00:00Z"),
      joinWindowMinutes: JOIN,
    });
    expect(missed.map((occurrence) => occurrence.start)).toEqual([
      at("2026-11-26T06:00:00Z"),
      at("2026-11-27T06:00:00Z"),
      at("2026-11-28T06:00:00Z"),
    ]);
  });

  it("has nothing for a deleted routine", () => {
    expect(
      missedOccurrences(routine({ deletedAt: at("2026-11-29T00:00:00Z") }), {
        since: null,
        now: at("2026-12-05T00:00:00Z"),
        joinWindowMinutes: JOIN,
      }),
    ).toEqual([]);
  });
});

describe("edits (PRD 9.11)", () => {
  const editedAt = at("2026-11-30T08:05:00Z"); // inside the 09:00 window
  const pinned = {
    occurrenceId: occurrenceId("routine-1", MONDAY_9),
    start: MONDAY_9,
    ...setup,
    name: "Old reading",
    minutes: 15,
  };
  const edited = routine({
    name: "New reading",
    minutes: 45,
    updatedAt: editedAt,
    pinned,
    schedule: { rule: "FREQ=DAILY", start: "2026-11-30", time: "09:00", timeZone: ZONE },
  });

  it("keeps the old setup for the occurrence already in its join window", () => {
    const due = occurrenceAt(edited, MONDAY_9, { now: editedAt, joinWindowMinutes: JOIN });
    expect(due.name).toBe("Old reading");
    expect(due.minutes).toBe(15);
    expect(due.end).toBe(MONDAY_9 + 15 * MINUTE);
    expect(due.state).toBe("due");
  });

  it("uses the new setup from the next occurrence", () => {
    const next = occurrenceAt(edited, at("2026-12-01T08:00:00Z"), {
      now: editedAt,
      joinWindowMinutes: JOIN,
    });
    expect(next.name).toBe("New reading");
    expect(next.minutes).toBe(45);
  });

  it("lists the pinned occurrence after the edit time, then the new rule", () => {
    expect(
      occurrenceStarts(
        edited,
        { from: editedAt, to: at("2026-12-01T09:00:00Z") },
        {
          now: editedAt,
          joinWindowMinutes: JOIN,
        },
      ),
    ).toEqual([MONDAY_9, at("2026-12-01T08:00:00Z")]);
  });

  it("drops the pinned occurrence once its window has closed", () => {
    const now = MONDAY_9 + 10 * MINUTE;
    expect(
      occurrenceStarts(
        edited,
        { from: now, to: at("2026-12-01T09:00:00Z") },
        {
          now,
          joinWindowMinutes: JOIN,
        },
      ),
    ).toEqual([at("2026-12-01T08:00:00Z")]);
  });

  it("misses the pinned occurrence under its old name", () => {
    const missed = missedOccurrences(edited, {
      since: at("2026-11-30T08:00:00Z"),
      now: at("2026-11-30T08:20:00Z"),
      joinWindowMinutes: JOIN,
    });
    expect(missed.map((occurrence) => occurrence.name)).toEqual(["Old reading"]);
  });
});

describe("daylight saving (TECH-STACK 8.1)", () => {
  it("keeps 07:00 in New York across spring forward", () => {
    const newYork = routine({
      schedule: {
        rule: "FREQ=DAILY",
        start: "2027-03-13",
        time: "07:00",
        timeZone: "America/New_York",
      },
      createdAt: at("2027-03-01T00:00:00Z"),
    });
    expect(
      occurrencesIn(
        newYork,
        { from: at("2027-03-13T00:00:00Z"), to: at("2027-03-15T23:00:00Z") },
        { now: at("2027-03-13T00:00:00Z"), joinWindowMinutes: JOIN },
      ).map((occurrence) => occurrence.start),
    ).toEqual([
      at("2027-03-13T12:00:00Z"), // 07:00 EST
      at("2027-03-14T11:00:00Z"), // 07:00 EDT
      at("2027-03-15T11:00:00Z"),
    ]);
  });

  it("keeps 07:00 in Berlin across fall back", () => {
    const berlin = routine({
      schedule: { rule: "FREQ=DAILY", start: "2026-10-24", time: "07:00", timeZone: ZONE },
      createdAt: at("2026-10-01T00:00:00Z"),
    });
    expect(
      occurrencesIn(
        berlin,
        { from: at("2026-10-24T00:00:00Z"), to: at("2026-10-26T12:00:00Z") },
        { now: at("2026-10-24T00:00:00Z"), joinWindowMinutes: JOIN },
      ).map((occurrence) => occurrence.start),
    ).toEqual([
      at("2026-10-24T05:00:00Z"), // 07:00 CEST
      at("2026-10-25T06:00:00Z"), // 07:00 CET
      at("2026-10-26T06:00:00Z"),
    ]);
  });

  it("moves a time the clock skips to the next real time", () => {
    // 02:30 does not exist in New York on 14 March 2027; it happens at 03:30.
    const gap = routine({
      schedule: {
        rule: "FREQ=DAILY",
        start: "2027-03-14",
        time: "02:30",
        timeZone: "America/New_York",
      },
      createdAt: at("2027-03-14T00:00:00Z"),
    });
    expect(
      occurrencesIn(
        gap,
        { from: at("2027-03-14T00:00:00Z"), to: at("2027-03-15T12:00:00Z") },
        { now: at("2027-03-14T00:00:00Z"), joinWindowMinutes: JOIN },
      ).map((occurrence) => occurrence.start),
    ).toEqual([
      at("2027-03-14T07:30:00Z"), // 02:30 does not exist; the clock jumps to 03:30
      at("2027-03-15T06:30:00Z"), // 02:30 EDT
    ]);
  });
});
