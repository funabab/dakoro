import { describe, expect, it } from "vitest";
import {
  ALL_DAYS,
  applyPreset,
  describeRepeat,
  describeSchedule,
  formatStart,
  googleCalendarUrl,
  monthChoices,
  nextStart,
  presetOf,
  type Schedule,
  toRule,
  withDays,
} from "./schedule";

/** Sunday 29 November 2026, the last Sunday of its month. */
const base: Schedule = {
  start: "2026-11-29",
  time: "07:00",
  unit: "day",
  every: 1,
  days: ALL_DAYS,
  monthBy: "date",
  end: { kind: "never" },
};

describe("a routine's schedule", () => {
  it("describes the common repeats in a few words", () => {
    expect(describeRepeat(base)).toBe("Every day");
    expect(describeRepeat(applyPreset(base, "weekdays"))).toBe("Weekdays");
    expect(describeRepeat(applyPreset(base, "weekly"))).toBe("Every Sun");
    expect(describeRepeat({ ...base, unit: "week", every: 2, days: [1, 4] })).toBe(
      "Every other week on Mon and Thu",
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
      "Every day at 07:00, until 28 Feb",
    );
    expect(describeSchedule({ ...base, end: { kind: "after", count: 12 } })).toBe(
      "Every day at 07:00, 12 times",
    );
  });

  it("names the monthly choices from the first day", () => {
    expect(monthChoices("2026-11-29")).toEqual({ date: "Day 29", weekday: "Last Sunday" });
    expect(monthChoices("2026-11-09")).toEqual({ date: "Day 9", weekday: "Second Monday" });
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

  it("writes a calendar-standard repeat rule", () => {
    expect(toRule({ ...base, unit: "week", days: [1, 4] })).toBe("FREQ=WEEKLY;BYDAY=MO,TH");
    expect(toRule({ ...base, unit: "month", monthBy: "weekday" })).toBe("FREQ=MONTHLY;BYDAY=-1SU");
    expect(toRule({ ...base, every: 3, end: { kind: "after", count: 5 } })).toBe(
      "FREQ=DAILY;INTERVAL=3;COUNT=5",
    );
    expect(toRule({ ...base, end: { kind: "on", date: "2027-02-28" } })).toBe(
      "FREQ=DAILY;UNTIL=20270228T235959Z",
    );
  });

  it("starts tomorrow when today's start time has passed (PRD 9.11)", () => {
    const daily = { ...base, time: "09:00" };
    expect(formatStart(nextStart(daily, "2026-11-29T09:05") as Date)).toBe("Mon 30 Nov, 09:00");
    expect(formatStart(nextStart(daily, "2026-11-29T08:55") as Date)).toBe("Sun 29 Nov, 09:00");
  });

  it("finds the next Monday or Thursday, and nothing after the end", () => {
    const twice: Schedule = { ...base, unit: "week", days: [1, 4] };
    expect(formatStart(nextStart(twice, "2026-11-29T12:00") as Date)).toBe("Mon 30 Nov, 07:00");
    const ended: Schedule = { ...base, end: { kind: "after", count: 1 } };
    expect(nextStart(ended, "2026-11-30T12:00")).toBeUndefined();
  });

  it("fills Google Calendar's event form", () => {
    const url = new URL(
      googleCalendarUrl("Morning reading", { ...base, unit: "week", days: [1, 4] }, 25),
    );
    expect(url.searchParams.get("text")).toBe("Morning reading");
    expect(url.searchParams.get("dates")).toBe("20261129T070000/20261129T072500");
    expect(url.searchParams.get("recur")).toBe("RRULE:FREQ=WEEKLY;BYDAY=MO,TH");
  });
});
