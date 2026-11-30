import { TZDate } from "@date-fns/tz";
import { RRule } from "rrule";
import { z } from "zod";

/**
 * When a routine repeats (PRD 9.11), with the flexibility of a calendar event
 * and none of its dialogs. The editor works with these choices; Firestore
 * stores the same schedule as an RFC 5545 rule, the first day and the user's
 * recorded IANA zone (`StoredSchedule`), so the ICS file, the Google Calendar
 * link and Dakoro's own occurrences all come from one description and can't
 * disagree (TECH-STACK 8).
 *
 * Days and times here are the user's wall clock. Only `StoredSchedule.timeZone`
 * turns them into instants, so daylight saving never moves a 07:00 routine.
 */

export type RepeatUnit = "day" | "week" | "month" | "year";

/** 0 is Sunday, as in `Date.getUTCDay()`. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type ScheduleEnd =
  | { kind: "never" }
  /** The last day it can fall on, as an ISO date in the user's zone. */
  | { kind: "on"; date: string }
  | { kind: "after"; count: number };

/**
 * The editor's choices. Like a calendar event, everything hangs off the first
 * day: a monthly routine repeats on that day's number or weekday position, a
 * yearly one on that date.
 */
export interface Schedule {
  /** The first day, as an ISO date ("YYYY-MM-DD"). */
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

/**
 * A schedule as stored and shared (PRD 9.11, TECH-STACK 8): the RFC 5545 rule
 * without its "RRULE:" prefix, the first day and time, and the user's recorded
 * zone. `start` and `time` are the DTSTART of the rule.
 */
export interface StoredSchedule {
  rule: string;
  start: string;
  time: string;
  timeZone: string;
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

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
  .refine(isRealDate, "That date does not exist");
const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM");
const weekday = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.literal(6),
]);

export const scheduleEndSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("never") }),
  z.object({ kind: z.literal("on"), date: isoDate }),
  z.object({ kind: z.literal("after"), count: z.number().int().min(1).max(999) }),
]);

/** What the editor fills in, checked as the user's own wall clock. */
export const scheduleSchema = z
  .object({
    start: isoDate,
    time: clockTime,
    unit: z.enum(["day", "week", "month", "year"]),
    every: z.number().int().min(1).max(99),
    days: z.array(weekday).max(7),
    monthBy: z.enum(["date", "weekday"]),
    end: scheduleEndSchema,
  })
  .superRefine((value, context) => {
    if (value.unit === "week" && value.days.length === 0) {
      context.addIssue({ code: "custom", message: "Pick at least one weekday", path: ["days"] });
    }
    if (value.end.kind === "on" && value.end.date < value.start) {
      context.addIssue({
        code: "custom",
        message: "The end date is before the first day",
        path: ["end", "date"],
      });
    }
  });

export const storedScheduleSchema = z.object({
  // FREQ=...;INTERVAL=...;BYDAY=...;COUNT=... or UNTIL=...
  rule: z.string().min(1).max(512).refine(isRoutineRule, "Not a repeat rule"),
  start: isoDate,
  time: clockTime,
  timeZone: z.string().min(1).max(64).refine(isTimeZone, "Not a known time zone"),
});

/** True for a rule `rrule` can read; a corrupt stored rule must never throw a list. */
export function isRoutineRule(value: string): boolean {
  try {
    RRule.fromString(`RRULE:${value}`);
    return true;
  } catch {
    return false;
  }
}

/** True for an IANA zone the runtime can resolve (TECH-STACK 8.1). */
export function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** True for a real calendar date, so "2026-02-30" is refused. */
export function isRealDate(value: string): boolean {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function at(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

/** A Sunday-based week, so weekday names can be made from an index. */
function dayName(day: Weekday) {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(2026, 10, 1 + day)));
}

export function weekdayOf(iso: string): Weekday {
  return at(iso).getUTCDay() as Weekday;
}

/**
 * Where the first day sits among its month's weekdays: 1 to 4, or -1 when it
 * is the last one (calendars say "the last Sunday", not "the fifth").
 */
export function weekdayPosition(iso: string): number {
  const date = at(iso);
  const day = date.getUTCDate();
  const daysInMonth = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0),
  ).getUTCDate();
  return day + 7 > daysInMonth ? -1 : Math.ceil(day / 7);
}

const POSITIONS = ["first", "second", "third", "fourth"] as const;

/** The two ways a monthly routine can repeat, named for its first day. */
export function monthChoices(start: string): Record<Schedule["monthBy"], string> {
  const position = weekdayPosition(start);
  const which = position === -1 ? "Last" : capitalise(POSITIONS[position - 1] ?? "first");
  return {
    date: `Day ${at(start).getUTCDate()}`,
    weekday: `${which} ${dayName(weekdayOf(start))}`,
  };
}

/** A yearly routine's date, e.g. "29 November". */
export function yearDate(start: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(at(start));
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function sameDays(a: readonly Weekday[], b: readonly Weekday[]): boolean {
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

const RULE_DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"] as const;
const UNIT_WORDS: Record<RepeatUnit, [one: string, many: string]> = {
  day: ["day", "days"],
  week: ["week", "weeks"],
  month: ["month", "months"],
  year: ["year", "years"],
};

function list(words: readonly string[]): string {
  if (words.length < 2) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

function everyWords(every: number, unit: RepeatUnit): string {
  const [one, many] = UNIT_WORDS[unit];
  if (every === 1) return `Every ${one}`;
  return `Every ${every} ${many}`;
}

/** The repeat in words, e.g. "Every 2 weeks on Monday and Thursday". No time, no end. */
export function describeRepeat(schedule: Schedule): string {
  const { unit, every, days, start } = schedule;
  if (unit === "day") return everyWords(every, "day");
  if (unit === "week") {
    if (every === 1 && sameDays(days, ALL_DAYS)) return "Every day";
    if (every === 1 && sameDays(days, WORK_DAYS)) return "Weekdays";
    const names = list(days.map(dayName));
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
function fixDay(text: string): string {
  return text.replace(/\b[a-z]+day\b/, capitalise);
}

/** The end in words, or nothing when it never ends. */
export function describeEnd(end: ScheduleEnd): string {
  if (end.kind === "on") {
    const date = new Intl.DateTimeFormat("en-GB", {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(at(end.date));
    return `until ${date}`;
  }
  if (end.kind === "after") return end.count === 1 ? "once" : `${end.count} times`;
  return "";
}

/** The whole schedule as one quiet line: "Every Monday and Thursday at 07:00". */
export function describeSchedule(schedule: Schedule): string {
  const end = describeEnd(schedule.end);
  return `${describeRepeat(schedule)} at ${schedule.time}${end ? `, ${end}` : ""}`;
}

function weekdayCode(day: Weekday): string {
  return RULE_DAYS[day] ?? "SU";
}

/** rrule numbers Monday as 0; the editor and `Date` number Sunday as 0. */
function ruleWeekdayToJs(day: number): Weekday {
  return ((day + 1) % 7) as Weekday;
}

/**
 * The choices as an RFC 5545 rule, the form routines are stored in and the ICS
 * file and Google Calendar link carry (TECH-STACK 8). Monthly and yearly rules
 * repeat on the first day's number, as a calendar event does, so the rule needs
 * no BYMONTHDAY: the DTSTART supplied with it says which day.
 */
export function ruleFromChoices(schedule: Schedule): string {
  const parts = [
    `FREQ=${{ day: "DAILY", week: "WEEKLY", month: "MONTHLY", year: "YEARLY" }[schedule.unit]}`,
  ];
  if (schedule.every > 1) parts.push(`INTERVAL=${schedule.every}`);
  if (schedule.unit === "week") {
    parts.push(`BYDAY=${schedule.days.map(weekdayCode).join(",")}`);
  }
  if (schedule.unit === "month" && schedule.monthBy === "weekday") {
    parts.push(`BYDAY=${weekdayPosition(schedule.start)}${weekdayCode(weekdayOf(schedule.start))}`);
  }
  if (schedule.end.kind === "after") parts.push(`COUNT=${schedule.end.count}`);
  if (schedule.end.kind === "on") {
    parts.push(`UNTIL=${schedule.end.date.replaceAll("-", "")}T235959Z`);
  }
  return parts.join(";");
}

/** Kept for the editor's older name; the rule is the same. */
export const toRule = ruleFromChoices;

/**
 * The editor's choices read back from a stored schedule. A rule written by
 * `ruleFromChoices` round-trips exactly; a hand-written one keeps everything
 * the editor can represent.
 */
export function choicesFromRule(schedule: StoredSchedule): Schedule {
  const options = RRule.fromString(`RRULE:${schedule.rule}`).options;
  const frequency = RRule.FREQUENCIES[options.freq] ?? "DAILY";
  const unit: RepeatUnit =
    frequency === "WEEKLY"
      ? "week"
      : frequency === "MONTHLY"
        ? "month"
        : frequency === "YEARLY"
          ? "year"
          : "day";
  const days =
    unit === "week"
      ? [...(options.byweekday ?? [])].map(ruleWeekdayToJs).sort((a, b) => a - b)
      : [...ALL_DAYS];
  const end: ScheduleEnd =
    options.count != null
      ? { kind: "after", count: options.count }
      : options.until != null
        ? { kind: "on", date: options.until.toISOString().slice(0, 10) }
        : { kind: "never" };
  return {
    start: schedule.start,
    time: schedule.time,
    unit,
    every: options.interval ?? 1,
    days,
    monthBy: unit === "month" && (options.bynweekday?.length ?? 0) > 0 ? "weekday" : "date",
    end,
  };
}

/** A start as "Mon 30 Nov, 07:00" in the user's recorded zone. */
export function formatStart(start: number, timeZone: string): string {
  const date = new TZDate(start, timeZone);
  const day = new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone,
  }).format(date);
  return `${day}, ${clock(date)}`;
}

/** The same start as a person plans it: "Today, 07:00", "Tomorrow, 07:00", then the date. */
export function formatWhen(start: number, timeZone: string, now: number): string {
  const today = new TZDate(now, timeZone);
  const day = new TZDate(start, timeZone);
  const sameDay = (a: TZDate, b: TZDate) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  if (sameDay(today, day)) return `Today, ${clock(day)}`;
  // Calendar arithmetic, not 24 hours: a day with a DST change is 23 or 25.
  const tomorrow = new TZDate(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() + 1,
    12,
    0,
    timeZone,
  );
  if (sameDay(tomorrow, day)) return `Tomorrow, ${clock(day)}`;
  return formatStart(start, timeZone);
}

function clock(date: TZDate): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}
