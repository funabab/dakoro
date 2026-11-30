import { describe, expect, it } from "vitest";
import { nameFromGoal, routineSaveInputSchema, routineSchema } from "./routine";
import {
  ALL_DAYS,
  applyPreset,
  choicesFromRule,
  describeRepeat,
  describeSchedule,
  formatStart,
  formatWhen,
  monthChoices,
  presetOf,
  ruleFromChoices,
  type Schedule,
  scheduleSchema,
  storedScheduleSchema,
  toRule,
  weekdayOf,
  weekdayPosition,
  withDays,
} from "./schedule";

/** Sunday 29 November 2026 at 07:00, the last Sunday of its month. */
const base: Schedule = {
  start: "2026-11-29",
  time: "07:00",
  unit: "day",
  every: 1,
  days: ALL_DAYS,
  monthBy: "date",
  end: { kind: "never" },
};

describe("a routine's schedule in words", () => {
  it("describes the common repeats", () => {
    expect(describeRepeat(base)).toBe("Every day");
    expect(describeRepeat(applyPreset(base, "weekdays"))).toBe("Weekdays");
    expect(describeRepeat(applyPreset(base, "weekly"))).toBe("Every Sunday");
    expect(describeRepeat({ ...base, unit: "week", every: 2, days: [1, 4] })).toBe(
      "Every 2 weeks on Monday and Thursday",
    );
    expect(describeRepeat({ ...base, unit: "day", every: 3 })).toBe("Every 3 days");
    expect(describeRepeat(applyPreset(base, "monthly"))).toBe("Every month on day 29");
    expect(describeRepeat({ ...base, unit: "month", monthBy: "weekday" })).toBe(
      "Every month on the last Sunday",
    );
    expect(describeRepeat(applyPreset(base, "yearly"))).toBe("Every year on 29 November");
  });

  it("adds the time and the end", () => {
    expect(describeSchedule({ ...base, end: { kind: "on", date: "2027-02-28" } })).toBe(
      "Every day at 07:00, until 28 February 2027",
    );
    expect(describeSchedule({ ...base, end: { kind: "after", count: 12 } })).toBe(
      "Every day at 07:00, 12 times",
    );
    expect(describeSchedule({ ...base, end: { kind: "after", count: 1 } })).toBe(
      "Every day at 07:00, once",
    );
  });

  it("names the monthly choices from the first day", () => {
    expect(monthChoices("2026-11-29")).toEqual({ date: "Day 29", weekday: "Last Sunday" });
    expect(monthChoices("2026-11-09")).toEqual({ date: "Day 9", weekday: "Second Monday" });
  });

  it("finds the first day's weekday and position", () => {
    expect(weekdayOf("2026-11-30")).toBe(1);
    expect(weekdayPosition("2026-11-09")).toBe(2);
    expect(weekdayPosition("2026-11-29")).toBe(-1);
  });

  it("lights the quick choice the schedule matches", () => {
    expect(presetOf(base)).toBe("daily");
    expect(presetOf(applyPreset(base, "weekdays"))).toBe("weekdays");
    expect(presetOf({ ...base, unit: "week", days: [1, 4] })).toBe("weekly");
    expect(presetOf({ ...base, unit: "week", every: 2, days: [1, 4] })).toBeUndefined();
  });

  it("turns a daily routine weekly when a day is taken off, and back", () => {
    const weekly = withDays(base, [1, 2, 3, 4, 5, 6]);
    expect(weekly.unit).toBe("week");
    expect(presetOf(weekly)).toBe("weekly");
    expect(withDays(weekly, ALL_DAYS).unit).toBe("day");
    expect(withDays(weekly, [])).toBe(weekly);
  });
});

describe("the RFC 5545 rule", () => {
  it("writes the calendar-standard rule for every choice", () => {
    expect(ruleFromChoices({ ...base, unit: "week", days: [1, 4] })).toBe(
      "FREQ=WEEKLY;BYDAY=MO,TH",
    );
    expect(ruleFromChoices({ ...base, unit: "week", every: 2, days: [1, 4] })).toBe(
      "FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH",
    );
    expect(ruleFromChoices({ ...base, unit: "month", monthBy: "weekday" })).toBe(
      "FREQ=MONTHLY;BYDAY=-1SU",
    );
    expect(ruleFromChoices({ ...base, every: 3, end: { kind: "after", count: 5 } })).toBe(
      "FREQ=DAILY;INTERVAL=3;COUNT=5",
    );
    expect(ruleFromChoices({ ...base, end: { kind: "on", date: "2027-02-28" } })).toBe(
      "FREQ=DAILY;UNTIL=20270228T235959Z",
    );
    expect(toRule(base)).toBe("FREQ=DAILY");
  });

  it("reads the choices back exactly", () => {
    const cases: Schedule[] = [
      base,
      { ...base, unit: "week", every: 2, days: [1, 4] },
      { ...base, unit: "day", every: 3, end: { kind: "after", count: 5 } },
      { ...base, unit: "month", monthBy: "weekday" },
      { ...base, unit: "month", every: 4 },
      { ...base, unit: "year", end: { kind: "on", date: "2030-11-29" } },
      applyPreset(base, "weekdays"),
    ];
    for (const choices of cases) {
      const stored = {
        rule: ruleFromChoices(choices),
        start: choices.start,
        time: choices.time,
        timeZone: "Europe/Berlin",
      };
      expect(storedScheduleSchema.safeParse(stored).success).toBe(true);
      expect(choicesFromRule(stored)).toEqual({
        ...choices,
        // A weekly rule lists its days; daily rules have none.
        days: choices.unit === "week" ? [...choices.days].sort((a, b) => a - b) : [...ALL_DAYS],
        // Only weekly and monthly need the extra fields; the rest round-trips as stored.
        monthBy: choices.unit === "month" ? choices.monthBy : "date",
      });
    }
  });

  it("keeps what the editor can show of a hand-written rule", () => {
    expect(
      choicesFromRule({
        rule: "FREQ=WEEKLY;BYDAY=MO,TH;UNTIL=20270228T235959Z",
        start: "2026-11-30",
        time: "07:00",
        timeZone: "UTC",
      }),
    ).toEqual({
      start: "2026-11-30",
      time: "07:00",
      unit: "week",
      every: 1,
      days: [1, 4],
      monthBy: "date",
      end: { kind: "on", date: "2027-02-28" },
    });
  });
});

describe("the schedule schema", () => {
  it("accepts a complete schedule", () => {
    expect(scheduleSchema.safeParse(base).success).toBe(true);
  });

  it("refuses a weekly schedule with no days", () => {
    expect(scheduleSchema.safeParse({ ...base, unit: "week", days: [] }).success).toBe(false);
  });

  it("refuses an end before the first day and impossible dates", () => {
    expect(
      scheduleSchema.safeParse({ ...base, end: { kind: "on", date: "2026-11-28" } }).success,
    ).toBe(false);
    expect(scheduleSchema.safeParse({ ...base, start: "2026-02-30" }).success).toBe(false);
    expect(scheduleSchema.safeParse({ ...base, time: "25:00" }).success).toBe(false);
    expect(scheduleSchema.safeParse({ ...base, every: 0 }).success).toBe(false);
  });
});

describe("starts in the user's zone", () => {
  it("says Today and Tomorrow in the recorded zone, not the device's", () => {
    // 29 November 2026, 22:00 in Berlin is still 29 November, and 07:00 the
    // next morning is tomorrow. A device in Los Angeles would see 13:00.
    const now = Date.parse("2026-11-29T21:00:00Z");
    const morning = Date.parse("2026-11-30T06:00:00Z");
    expect(formatWhen(morning, "Europe/Berlin", now)).toBe("Tomorrow, 07:00");
    expect(formatWhen(Date.parse("2026-11-29T06:00:00Z"), "Europe/Berlin", now)).toBe(
      "Today, 07:00",
    );
    expect(formatWhen(Date.parse("2026-12-03T06:00:00Z"), "Europe/Berlin", now)).toBe(
      "Thu 3 Dec, 07:00",
    );
    expect(formatStart(Date.parse("2026-11-30T06:00:00Z"), "Europe/Berlin")).toBe(
      "Mon 30 Nov, 07:00",
    );
  });

  it("counts tomorrow as a calendar day across a daylight saving change", () => {
    // Berlin falls back on 25 October 2026, a 25-hour day. At 00:30 local,
    // adding 24 hours is still 25 October; tomorrow is the 26th.
    const now = Date.parse("2026-10-24T22:30:00Z");
    expect(formatWhen(Date.parse("2026-10-25T06:00:00Z"), "Europe/Berlin", now)).toBe(
      "Today, 07:00",
    );
    expect(formatWhen(Date.parse("2026-10-26T06:00:00Z"), "Europe/Berlin", now)).toBe(
      "Tomorrow, 07:00",
    );
    expect(formatWhen(Date.parse("2026-10-27T06:00:00Z"), "Europe/Berlin", now)).toBe(
      "Tue 27 Oct, 07:00",
    );
  });
});

describe("a routine's stored shape", () => {
  const routine = {
    id: "routine-1",
    name: "Morning reading",
    goal: "Read one chapter of my book",
    where: "on-screen" as const,
    mode: "focused" as const,
    minutes: 25,
    keyNames: ["book"],
    schedule: {
      rule: "FREQ=WEEKLY;BYDAY=MO,TH",
      start: "2026-11-30",
      time: "07:00",
      timeZone: "Europe/Berlin",
    },
    createdAt: 1_796_000_000_000,
    updatedAt: null,
    deletedAt: null,
    pinned: null,
  };

  it("accepts a routine the app writes", () => {
    expect(routineSchema.safeParse(routine).success).toBe(true);
  });

  it("keeps an offline routine without a mode", () => {
    expect(routineSchema.safeParse({ ...routine, where: "offline", mode: null }).success).toBe(
      true,
    );
    expect(routineSchema.safeParse({ ...routine, where: "offline" }).success).toBe(false);
    expect(routineSchema.safeParse({ ...routine, mode: null }).success).toBe(false);
  });

  it("caps the name, the goal and the key names", () => {
    expect(routineSchema.safeParse({ ...routine, name: "a".repeat(41) }).success).toBe(false);
    expect(routineSchema.safeParse({ ...routine, goal: "a".repeat(2001) }).success).toBe(false);
    expect(
      routineSchema.safeParse({ ...routine, keyNames: ["a", "b", "c", "d", "e", "f"] }).success,
    ).toBe(false);
  });

  it("accepts only a real IANA zone and a real time", () => {
    expect(
      routineSchema.safeParse({
        ...routine,
        schedule: { ...routine.schedule, time: "7:00" },
      }).success,
    ).toBe(false);
    expect(
      routineSchema.safeParse({
        ...routine,
        schedule: { ...routine.schedule, timeZone: "Mars/Base" },
      }).success,
    ).toBe(false);
    expect(
      routineSchema.safeParse({
        ...routine,
        schedule: { ...routine.schedule, timeZone: "" },
      }).success,
    ).toBe(false);
  });

  it("accepts the pinned occurrence an edit leaves behind", () => {
    expect(
      routineSchema.safeParse({
        ...routine,
        pinned: {
          occurrenceId: "routine-1_1796000400000",
          start: 1_796_000_400_000,
          name: "Morning reading",
          goal: "Read one chapter of my book",
          where: "on-screen",
          mode: "focused",
          minutes: 25,
          keyNames: ["book"],
        },
      }).success,
    ).toBe(true);
  });
});

describe("the editor's save input", () => {
  const input = {
    name: "",
    goal: "Read one chapter",
    where: "on-screen" as const,
    mode: "relaxed" as const,
    minutes: 25,
    keyNames: ["book"],
    schedule: base,
  };

  it("accepts a blank name to fill from the goal", () => {
    expect(routineSaveInputSchema.safeParse(input).success).toBe(true);
  });

  it("requires a goal and a mode on screen; an offline mode is ignored", () => {
    expect(routineSaveInputSchema.safeParse({ ...input, goal: "  " }).success).toBe(false);
    expect(routineSaveInputSchema.safeParse({ ...input, mode: null }).success).toBe(false);
    expect(
      routineSaveInputSchema.safeParse({ ...input, where: "offline", mode: null }).success,
    ).toBe(true);
    // The editor sends no mode offline; a stray one is dropped by saveRoutine.
    expect(
      routineSaveInputSchema.safeParse({ ...input, where: "offline", mode: "relaxed" }).success,
    ).toBe(true);
  });

  it("makes a name from the goal until one is typed", () => {
    expect(nameFromGoal("Read one chapter of my book")).toBe("Read one chapter of my book");
    expect(nameFromGoal("Read one chapter. Then stretch")).toBe("Read one chapter");
    expect(nameFromGoal(". Read later")).toBe("Read later");
    expect(nameFromGoal("  \n ")).toBe("");
    expect(nameFromGoal("Study the whole of chapter twelve before lunch", 40)).toBe(
      "Study the whole of chapter twelve…",
    );
    expect(nameFromGoal("a".repeat(50), 10)).toBe("aaaaaaaaaa…");
  });
});
