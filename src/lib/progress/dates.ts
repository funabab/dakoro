import { TZDate } from "@date-fns/tz";

/**
 * Calendar days in the user's recorded time zone (PRD 9.12, 9.13, 9.15;
 * TECH-STACK 8.1). Stored times are server milliseconds; a day is the
 * calendar day those milliseconds fall on in the recorded zone, never on the
 * device's own zone. `@date-fns/tz` applies the zone's daylight saving rules,
 * so a 23- or 25-hour day still yields one calendar day.
 *
 * Day keys are `YYYY-MM-DD` strings and day-to-day arithmetic runs on UTC
 * midnights, so adding a day always adds one calendar day, DST or not.
 */

const DAY_MS = 86_400_000;

export function isValidTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** The recorded zone, or UTC when a record is missing or invalid. */
export function resolveTimeZone(zone: string | null | undefined): string {
  return zone && isValidTimeZone(zone) ? zone : "UTC";
}

/**
 * One earlier zone and the instant it stopped applying (PRD 9.15). A time
 * zone change applies from the next day: today finishes in the old zone, so
 * `until` is the start of the day after the change, in the old zone.
 */
export interface ZoneChange {
  zone: string;
  /** Milliseconds since the epoch; times before it are counted in `zone`. */
  until: number;
}

/**
 * The recorded zone with every zone it replaced. Days are worked out in the
 * zone that was in force at that moment, so a change never recalculates a
 * past day, streak or award.
 */
export interface ZoneTimeline {
  /** The zone in force once every change has taken effect. */
  zone: string;
  /** Earlier zones, oldest first. */
  history: readonly ZoneChange[];
}

/** A single zone, or a zone with its history. */
export type ZoneLike = string | ZoneTimeline;

/** The zone that was in force at a moment. */
export function zoneAt(zone: ZoneLike, at: number): string {
  if (typeof zone === "string") return resolveTimeZone(zone);
  for (const change of zone.history) {
    if (at < change.until) return resolveTimeZone(change.zone);
  }
  return resolveTimeZone(zone.zone);
}

/** Reads a stored history leniently: a damaged entry is dropped, not fatal. */
export function zoneHistoryFrom(value: unknown): ZoneChange[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (entry): entry is ZoneChange =>
        typeof entry === "object" &&
        entry !== null &&
        typeof (entry as ZoneChange).zone === "string" &&
        isValidTimeZone((entry as ZoneChange).zone) &&
        Number.isFinite((entry as ZoneChange).until),
    )
    .map((entry) => ({ zone: entry.zone, until: entry.until }))
    .sort((a, b) => a.until - b.until);
}

/**
 * The first instant of the day after `at`, in the zone: when a zone changed
 * at `at` stops applying (PRD 9.15).
 */
export function startOfNextDay(at: number, timeZone: string): number {
  const date = new TZDate(at, resolveTimeZone(timeZone));
  return new TZDate(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + 1,
    0,
    0,
    0,
    resolveTimeZone(timeZone),
  ).getTime();
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** The calendar day of a server time, in the zone. */
export function isoDay(at: number, timeZone: ZoneLike): string {
  const date = new TZDate(at, zoneAt(timeZone, at));
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Minutes since local midnight, in the zone (0 to 1439). */
export function minutesOfDay(at: number, timeZone: ZoneLike): number {
  const date = new TZDate(at, zoneAt(timeZone, at));
  return date.getHours() * 60 + date.getMinutes();
}

/** The hour of the day, in the zone (0 to 23). */
export function hourOfDay(at: number, timeZone: ZoneLike): number {
  return new TZDate(at, zoneAt(timeZone, at)).getHours();
}

function isoMidnight(day: string): number {
  return Date.parse(`${day}T00:00:00Z`);
}

export function isIsoDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const parsed = isoMidnight(day);
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === day;
}

/** Today's day key for a server time, in the zone. */
export function todayIn(now: number, timeZone: ZoneLike): string {
  return isoDay(now, timeZone);
}

/** Adds whole calendar days to a day key. DST never changes the result. */
export function addDays(day: string, days: number): string {
  return new Date(isoMidnight(day) + days * DAY_MS).toISOString().slice(0, 10);
}

/** `b - a` in whole calendar days. */
export function daysBetween(a: string, b: string): number {
  return Math.round((isoMidnight(b) - isoMidnight(a)) / DAY_MS);
}

/** 0 is Sunday, as in `Date.getUTCDay()`, for a day key. */
export function weekdayOf(day: string): number {
  return new Date(isoMidnight(day)).getUTCDay();
}

/**
 * The days in a range, oldest first, ending at `end` (inclusive). A negative
 * or zero count returns no days.
 */
export function dayRange(end: string, days: number): string[] {
  const count = Math.max(0, Math.floor(days));
  return Array.from({ length: count }, (_, index) => addDays(end, index - (count - 1)));
}
