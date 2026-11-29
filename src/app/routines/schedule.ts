import { RRule } from "rrule";

export type RepeatUnit = "day" | "week" | "month" | "year";

/** 0 is Sunday, as in `Date.getUTCDay()`. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type ScheduleEnd =
  | { kind: "never" }
  /** The last day it can fall on, as an ISO date. */
  | { kind: "on"; date: string }
  | { kind: "after"; count: number };

/**
 * When a routine repeats (PRD 9.11), with a calendar event's flexibility.
 * Like a calendar event, everything hangs off the first day: a monthly
 * routine repeats on that day's number or weekday position, a yearly one
 * on that date. Days and times are in the user's recorded time zone.
 */
export interface Schedule {
  /** The first day, as an ISO date. */
  start: string;
  /** The start time, 24-hour "HH:MM". */
  time: string;
  unit: RepeatUnit;
  /** Every `every` units: 2 with "week" is every other week. */
  every: number;
  /** With "week": the weekdays it runs on. */
  days: readonly Weekday[];
  /** With "month": the first day's number ("day 29") or its position ("last Sunday"). */
  monthBy: "date" | "weekday";
  end: ScheduleEnd;
}

export const ALL_DAYS: readonly Weekday[] = [0, 1, 2, 3, 4, 5, 6];
export const WORK_DAYS: readonly Weekday[] = [1, 2, 3, 4, 5];

/** The quick choices in the editor; each is a starting point, not a mode. */
export const PRESETS = ["daily", "weekdays", "weekly", "monthly", "yearly"] as const;
export type Preset = (typeof PRESETS)[number];
export const PRESET_LABELS: Record<Preset, string> = {
  daily: "Daily",
  weekdays: "Weekdays",
  weekly: "Weekly",
  monthly: "Monthly",
  yearly: "Yearly",
};

const utc = { timeZone: "UTC" } as const;
const DAY_LONG = new Intl.DateTimeFormat("en-GB", { weekday: "long", ...utc });
const DAY_SHORT = new Intl.DateTimeFormat("en-GB", { weekday: "short", ...utc });
const MONTH_DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", ...utc });
const SHORT_DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", ...utc });
const NEXT = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  ...utc,
});
const UNIT_WORDS: Record<RepeatUnit, string> = {
  day: "day",
  week: "week",
  month: "month",
  year: "year",
};
const POSITIONS = ["first", "second", "third", "fourth"] as const;
const RULE_DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"] as const;

function at(iso: string) {
  return new Date(`${iso}T00:00:00Z`);
}

/** A Sunday-based week, so weekday names can be made from an index. */
function dayName(day: Weekday, format = DAY_SHORT) {
  return format.format(new Date(Date.UTC(2026, 10, 1 + day)));
}

export function weekdayOf(iso: string): Weekday {
  return at(iso).getUTCDay() as Weekday;
}

/**
 * Where the first day sits among its month's weekdays: 1 to 4, or -1 when
 * it is the last one (calendars say "the last Sunday", not "the fifth").
 */
export function weekdayPosition(iso: string): number {
  const date = at(iso);
  const day = date.getUTCDate();
  const daysInMonth = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0),
  ).getUTCDate();
  return day + 7 > daysInMonth ? -1 : Math.ceil(day / 7);
}

/** The two ways a monthly routine can repeat, named for its first day. */
export function monthChoices(start: string): Record<Schedule["monthBy"], string> {
  const position = weekdayPosition(start);
  const which = position === -1 ? "Last" : capitalise(POSITIONS[position - 1] ?? "first");
  return {
    date: `Day ${at(start).getUTCDate()}`,
    weekday: `${which} ${dayName(weekdayOf(start), DAY_LONG)}`,
  };
}

/** A yearly routine's date, e.g. "29 November". */
export function yearDate(start: string) {
  return MONTH_DAY.format(at(start));
}

function capitalise(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function sameDays(a: readonly Weekday[], b: readonly Weekday[]) {
  return a.length === b.length && b.every((day) => a.includes(day));
}

/** Which quick choice the schedule matches, so the editor can light it. */
export function presetOf(schedule: Schedule): Preset | undefined {
  if (schedule.every !== 1) {
    return undefined;
  }
  if (schedule.unit === "day") return "daily";
  if (schedule.unit === "month") return "monthly";
  if (schedule.unit === "year") return "yearly";
  if (sameDays(schedule.days, ALL_DAYS)) return "daily";
  return sameDays(schedule.days, WORK_DAYS) ? "weekdays" : "weekly";
}

/** A quick choice applied to a schedule; the first day, time and end are kept. */
export function applyPreset(schedule: Schedule, preset: Preset): Schedule {
  const base = { ...schedule, every: 1 };
  switch (preset) {
    case "daily":
      return { ...base, unit: "day", days: ALL_DAYS };
    case "weekdays":
      return { ...base, unit: "week", days: WORK_DAYS };
    case "weekly":
      return { ...base, unit: "week", days: [weekdayOf(schedule.start)] };
    case "monthly":
      return { ...base, unit: "month" };
    default:
      return { ...base, unit: "year" };
  }
}

/** The weekdays to show lit: every day for a daily routine. */
export function shownDays(schedule: Schedule): readonly Weekday[] {
  return schedule.unit === "day" ? ALL_DAYS : schedule.days;
}

/**
 * Changing the lit weekdays. Taking a day off a daily routine makes it a
 * weekly one on the days that are left; lighting all seven makes a
 * weekly routine daily again.
 */
export function withDays(schedule: Schedule, days: readonly Weekday[]): Schedule {
  const sorted = [...days].sort((a, b) => a - b);
  if (sorted.length === 0) return schedule;
  if (schedule.every === 1 && sorted.length === 7) {
    return { ...schedule, unit: "day", days: ALL_DAYS };
  }
  return { ...schedule, unit: "week", days: sorted };
}

function list(words: readonly string[]) {
  if (words.length < 2) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

function everyWords(every: number, unit: RepeatUnit) {
  if (every === 1) return `Every ${UNIT_WORDS[unit]}`;
  return every === 2 ? `Every other ${UNIT_WORDS[unit]}` : `Every ${every} ${UNIT_WORDS[unit]}s`;
}

/** The repeat in words, e.g. "Every other week on Mon and Thu". No time, no end. */
export function describeRepeat(schedule: Schedule): string {
  const { unit, every, days, start } = schedule;
  if (unit === "day") return everyWords(every, "day");
  if (unit === "week") {
    if (every === 1 && sameDays(days, ALL_DAYS)) return "Every day";
    if (every === 1 && sameDays(days, WORK_DAYS)) return "Weekdays";
    const names = list(days.map((day) => dayName(day)));
    return every === 1 ? `Every ${names}` : `${everyWords(every, "week")} on ${names}`;
  }
  if (unit === "month") {
    const choice = monthChoices(start)[schedule.monthBy];
    const on = schedule.monthBy === "date" ? choice.toLowerCase() : `the ${choice.toLowerCase()}`;
    return `${everyWords(every, "month")} on ${fixDay(on)}`;
  }
  return `${everyWords(every, "year")} on ${yearDate(start)}`;
}

/** Weekday names keep their capital inside a sentence. */
function fixDay(text: string) {
  return text.replace(/\b[a-z]+day\b/, capitalise);
}

/** The end in words, or nothing when it never ends. */
export function describeEnd(end: ScheduleEnd): string {
  if (end.kind === "on") return `until ${SHORT_DATE.format(at(end.date))}`;
  if (end.kind === "after") return end.count === 1 ? "once" : `${end.count} times`;
  return "";
}

/** The whole schedule as one quiet line: "Every Mon and Thu at 07:00, until 28 Feb". */
export function describeSchedule(schedule: Schedule): string {
  const end = describeEnd(schedule.end);
  return `${describeRepeat(schedule)} at ${schedule.time}${end ? `, ${end}` : ""}`;
}

/**
 * The schedule as a calendar-standard repeat rule (RFC 5545), the form
 * routines are stored in and the ICS file and Google Calendar link carry
 * (TECH-STACK 8), so Dakoro's occurrences and the calendar can't disagree.
 */
export function toRule(schedule: Schedule): string {
  const parts = [
    `FREQ=${{ day: "DAILY", week: "WEEKLY", month: "MONTHLY", year: "YEARLY" }[schedule.unit]}`,
  ];
  if (schedule.every > 1) parts.push(`INTERVAL=${schedule.every}`);
  if (schedule.unit === "week") {
    parts.push(`BYDAY=${schedule.days.map((day) => RULE_DAYS[day]).join(",")}`);
  }
  if (schedule.unit === "month" && schedule.monthBy === "weekday") {
    parts.push(`BYDAY=${weekdayPosition(schedule.start)}${RULE_DAYS[weekdayOf(schedule.start)]}`);
  }
  if (schedule.end.kind === "after") parts.push(`COUNT=${schedule.end.count}`);
  if (schedule.end.kind === "on") {
    parts.push(`UNTIL=${schedule.end.date.replaceAll("-", "")}T235959Z`);
  }
  return parts.join(";");
}

/**
 * The next start at or after `from` ("YYYY-MM-DDTHH:MM", the user's wall
 * clock), or `undefined` when the routine has ended. Wall-clock times are
 * worked out as if they were UTC, so no device time zone gets in.
 */
export function nextStart(schedule: Schedule, from: string): Date | undefined {
  const rule = RRule.fromString(
    `DTSTART:${schedule.start.replaceAll("-", "")}T${schedule.time.replace(":", "")}00Z\nRRULE:${toRule(schedule)}`,
  );
  return rule.after(new Date(`${from}:00Z`), true) ?? undefined;
}

/** A start as "Mon 30 Nov, 07:00". */
export function formatStart(date: Date) {
  return `${NEXT.format(date)}, ${date.toISOString().slice(11, 16)}`;
}

/**
 * Google Calendar's "add event" link with the routine filled in
 * (PRD 9.11). Built by hand, as TECH-STACK 8 says; no time zone is sent,
 * so Google uses the calendar's own.
 */
export function googleCalendarUrl(name: string, schedule: Schedule, minutes: number): string {
  const first = new Date(`${schedule.start}T${schedule.time}:00Z`);
  const stamp = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}Z/g, "");
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: name,
    dates: `${stamp(first)}/${stamp(new Date(first.getTime() + minutes * 60_000))}`,
    recur: `RRULE:${toRule(schedule)}`,
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}

/** Whether it runs on each of the `count` days from `from` (an ISO date), for a week strip. */
export function runsOn(schedule: Schedule, from: string, count = 7): boolean[] {
  const rule = RRule.fromString(
    `DTSTART:${schedule.start.replaceAll("-", "")}T000000Z\nRRULE:${toRule(schedule)}`,
  );
  const first = at(from).getTime();
  const days = rule
    .between(new Date(first), new Date(first + count * 86_400_000 - 1), true)
    .map((date) => date.toISOString().slice(0, 10));
  return Array.from({ length: count }, (_, index) =>
    days.includes(new Date(first + index * 86_400_000).toISOString().slice(0, 10)),
  );
}
