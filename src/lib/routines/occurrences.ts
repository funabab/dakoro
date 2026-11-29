import { TZDate } from "@date-fns/tz";
import { RRule } from "rrule";
import { activeFrom, type Routine, type RoutineSetup, routineSetup } from "./routine";
import type { StoredSchedule } from "./schedule";

/**
 * Routine occurrences (PRD 9.11): the next start, the occurrences in a window,
 * the join window and the occurrences missed while the app was closed.
 *
 * The schedule is the user's wall clock in their recorded zone, so every
 * occurrence is built from the rule's wall-clock time and then turned into an
 * instant with `@date-fns/tz`. Daylight saving therefore never moves a 07:00
 * routine, and a device in another zone changes nothing (TECH-STACK 8.1).
 *
 * An occurrence is identified by its routine and start instant, so skipping,
 * joining and missing are one record per occurrence, not one per view.
 */

export interface OccurrenceRange {
  /** Inclusive, in milliseconds since the epoch. */
  from: number;
  /** Inclusive, in milliseconds since the epoch. */
  to: number;
}

export interface OccurrenceOptions {
  /** The trusted clock's now, in milliseconds. */
  now: number;
  /** `VITE_JOIN_WINDOW_MINUTES` (PRD Appendix A). */
  joinWindowMinutes: number;
}

export type OccurrenceState = "upcoming" | "due" | "closed";

/** One occurrence with the setup it will start, already resolved. */
export interface RoutineOccurrence extends RoutineSetup {
  id: string;
  routineId: string;
  /** The start instant, in milliseconds since the epoch. */
  start: number;
  /** When the planned session ends, in milliseconds since the epoch. */
  end: number;
  /** The end of the join window (the start plus the developer setting). */
  joinUntil: number;
  state: OccurrenceState;
}

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
/** The zone's offset from UTC is at most 14 hours; two days is safely wider. */
const WALL_MARGIN_MS = 2 * DAY_MS;
/** A runaway range (a routine left alone for years) is capped. */
const MAX_OCCURRENCES = 1000;

/** Which end of a long range survives the cap. */
export type OccurrenceCap = "oldest" | "newest";
/** A yearly routine is at most 366 days away; a leap year needs the extra. */
export const NEXT_START_HORIZON_MS = 400 * DAY_MS;
/**
 * How far before the last visit a miss may have closed. The visit's server
 * time can land after the `now` the catch-up used (a slow or queued write), so
 * looking back lets that missed occurrence be logged on the next open; the
 * deterministic id makes the overlap harmless.
 */
const MISSED_LOOKBACK_MS = 15 * MINUTE_MS;

/** The id shared with a session record's `routineOccurrenceId`. */
export function occurrenceId(routineId: string, start: number): string {
  return `${routineId}_${start}`;
}

function ruleOf(schedule: StoredSchedule): RRule {
  const dtstart = `${schedule.start.replaceAll("-", "")}T${schedule.time.replace(":", "")}00Z`;
  return RRule.fromString(`DTSTART:${dtstart}\nRRULE:${schedule.rule}`);
}

/** A UTC instant as the calendar form writes it: "YYYYMMDDTHHMMSSZ". */
export function utcStamp(instant: number): string {
  return new Date(instant)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

/**
 * The rule's first real occurrence (PRD 9.11), as wall clock and instant. The
 * editor seeds `start` with today, which need not match the rule's weekdays: a
 * Mon/Thu routine created on a Sunday starts on Monday, and its calendar file
 * must say so (RFC 5545 3.8.5.3: DTSTART is the first instance).
 */
export function firstRuleOccurrence(schedule: StoredSchedule): {
  date: string;
  time: string;
  start: number;
} {
  const [year, month, day] = schedule.start.split("-").map(Number) as [number, number, number];
  const [hours, minutes] = schedule.time.split(":").map(Number) as [number, number];
  const startWall = new Date(Date.UTC(year, month - 1, day, hours, minutes));
  const first = ruleOf(schedule).after(new Date(startWall.getTime() - 1), true);
  if (first === null) throw new Error("The routine's rule has no occurrence.");
  return {
    date: first.toISOString().slice(0, 10),
    time: first.toISOString().slice(11, 16),
    start: instantAt(first, schedule.timeZone),
  };
}

/**
 * The rule's last occurrence as an instant, or null when the rule never ends.
 * `UNTIL` in the stored rule is a wall-clock end of day; a calendar needs the
 * real UTC instant of the last occurrence in the routine's zone.
 */
export function lastRuleStart(schedule: StoredSchedule): number | null {
  const rule = ruleOf(schedule);
  const until = rule.options.until;
  if (until === null) return null;
  const last = rule.before(new Date(until.getTime() + 1), true);
  return last === null ? null : instantAt(last, schedule.timeZone);
}

/** An instant's date on the routine's wall clock, "YYYY-MM-DD". */
function wallDate(instant: number, timeZone: string): string {
  return wallAt(instant, timeZone).toISOString().slice(0, 10);
}

/** A stored schedule's first day and time as the instant it happens. */
function scheduleStart(schedule: StoredSchedule): number {
  const [year, month, day] = schedule.start.split("-").map(Number) as [number, number, number];
  const [hours, minutes] = schedule.time.split(":").map(Number) as [number, number];
  return instantAt(new Date(Date.UTC(year, month - 1, day, hours, minutes)), schedule.timeZone);
}

/**
 * The stored first day moved to the first occurrence Dakoro counts, when the
 * editor's seeded day and time have already passed (PRD 9.11). A COUNT rule
 * then counts the same N occurrences the calendar file shows, because both
 * start at that occurrence (RFC 5545 3.8.5.3); without the move the calendar
 * counts an occurrence that happened before the routine existed and the user
 * gets one fewer. A schedule whose first day is still ahead is left alone.
 */
export function countedStart(schedule: StoredSchedule, now: number): string {
  if (scheduleStart(schedule) >= now) return schedule.start;
  const next = ruleStarts(schedule, { from: now, to: now + NEXT_START_HORIZON_MS }, 1, "oldest")[0];
  return next === undefined ? schedule.start : wallDate(next, schedule.timeZone);
}

/** A wall-clock date read as if it were UTC, the way rrule emits occurrences. */
function wallAt(instant: number, timeZone: string): Date {
  const date = new TZDate(instant, timeZone);
  return new Date(
    Date.UTC(
      date.getFullYear(),
      date.getMonth(),
      date.getDate(),
      date.getHours(),
      date.getMinutes(),
    ),
  );
}

/** A wall-clock time in the user's zone, turned into the instant it happens. */
function instantAt(wall: Date, timeZone: string): number {
  return new TZDate(
    wall.getUTCFullYear(),
    wall.getUTCMonth(),
    wall.getUTCDate(),
    wall.getUTCHours(),
    wall.getUTCMinutes(),
    timeZone,
  ).getTime();
}

/**
 * The rule's starts between two instants. The range is widened by two days on
 * each side in wall-clock terms before converting back, so a zone's offset can
 * never hide an occurrence at the edge. When a long range exceeds `limit`, the
 * newest starts survive so the nearest upcoming occurrences are the ones a
 * window shows; `nextStart` asks for the oldest instead.
 */
export function ruleStarts(
  schedule: StoredSchedule,
  range: OccurrenceRange,
  limit = MAX_OCCURRENCES,
  keep: OccurrenceCap = "newest",
): number[] {
  const fromWall = wallAt(range.from, schedule.timeZone).getTime() - WALL_MARGIN_MS;
  const toWall = wallAt(range.to, schedule.timeZone).getTime() + WALL_MARGIN_MS;
  const starts = ruleOf(schedule)
    .between(new Date(fromWall), new Date(toWall), true)
    .map((wall) => instantAt(wall, schedule.timeZone))
    .filter((start) => start >= range.from && start <= range.to)
    .sort((a, b) => a - b);
  if (starts.length <= limit) return starts;
  return keep === "newest" ? starts.slice(-limit) : starts.slice(0, limit);
}

/**
 * Every occurrence start in a range, rule and pinned occurrence together. Rule
 * occurrences count from the routine's creation (or its last edit); the pinned
 * occurrence is the one already in its window when the edit landed, so it
 * survives the new rule until its window closes (PRD 9.11). A long range keeps
 * its newest starts; `limit` is infinite for catch-up, which must not drop a
 * miss it hasn't logged.
 */
export function occurrenceStarts(
  routine: Routine,
  range: OccurrenceRange,
  options: OccurrenceOptions,
  limit = MAX_OCCURRENCES,
): number[] {
  const windowMs = options.joinWindowMinutes * MINUTE_MS;
  const starts = ruleStarts(
    routine.schedule,
    {
      from: Math.max(range.from, activeFrom(routine)),
      to: range.to,
    },
    limit,
  );
  const pinned = routine.pinned;
  // The pinned occurrence appears until its join window closes, even if the
  // new rule no longer includes that day.
  if (pinned && pinned.start <= range.to && pinned.start + windowMs > range.from) {
    starts.push(pinned.start);
  }
  return [...new Set(starts)].sort((a, b) => a - b);
}

/** The setup an occurrence starts: the pinned one when it is that occurrence. */
function setupOf(routine: Routine, id: string): RoutineSetup {
  const pinned = routine.pinned;
  if (pinned?.occurrenceId === id) {
    return {
      name: pinned.name,
      goal: pinned.goal,
      where: pinned.where,
      mode: pinned.mode,
      minutes: pinned.minutes,
      keyNames: pinned.keyNames,
    };
  }
  return routineSetup(routine);
}

/** One occurrence, with its setup, state and join window. */
export function occurrenceAt(
  routine: Routine,
  start: number,
  options: OccurrenceOptions,
): RoutineOccurrence {
  const id = occurrenceId(routine.id, start);
  const setup = setupOf(routine, id);
  const joinUntil = start + options.joinWindowMinutes * MINUTE_MS;
  const state: OccurrenceState =
    options.now < start ? "upcoming" : options.now < joinUntil ? "due" : "closed";
  return {
    id,
    routineId: routine.id,
    ...setup,
    start,
    end: start + setup.minutes * MINUTE_MS,
    joinUntil,
    state,
  };
}

/** All occurrences in a range, oldest first, closed ones included. */
export function occurrencesIn(
  routine: Routine,
  range: OccurrenceRange,
  options: OccurrenceOptions,
): RoutineOccurrence[] {
  return occurrenceStarts(routine, range, options).map((start) =>
    occurrenceAt(routine, start, options),
  );
}

/**
 * The next start at or after `now`, including one that is due now. A deleted
 * routine has none. The pinned occurrence counts while its window is open.
 * Starts already skipped or joined are passed over, so such an occurrence is
 * never the next one (PRD 9.11).
 */
export function nextStart(
  routine: Routine,
  now: number,
  joinWindowMinutes: number,
  excluded: ReadonlySet<number> = new Set(),
): number | null {
  if (routine.deletedAt !== null) return null;
  const windowMs = joinWindowMinutes * MINUTE_MS;
  if (
    routine.pinned &&
    routine.pinned.start <= now &&
    routine.pinned.start + windowMs > now &&
    !excluded.has(routine.pinned.start)
  ) {
    return routine.pinned.start;
  }
  const active = activeFrom(routine);
  // An occurrence that started just before now is still the next one while
  // its join window is open; the page shows it as due rather than skipping to
  // tomorrow.
  const recent = ruleStarts(
    routine.schedule,
    { from: Math.max(now - windowMs, active), to: now },
    8,
    "oldest",
  ).filter((start) => start + windowMs > now && !excluded.has(start));
  const due = recent.at(-1);
  if (due !== undefined) return due;

  // A skipped or joined future occurrence moves the answer to the one after it.
  let from = Math.max(now, active);
  for (let attempt = 0; attempt < MAX_OCCURRENCES; attempt++) {
    const candidate = ruleStarts(
      routine.schedule,
      { from, to: from + NEXT_START_HORIZON_MS },
      1,
      "oldest",
    )[0];
    if (candidate === undefined) return null;
    if (!excluded.has(candidate)) return candidate;
    from = candidate + 1;
  }
  return null;
}

/**
 * The rule occurrence right before an instant, or null when the routine has
 * none (it was created after that occurrence). The routines page shows this
 * occurrence's skip or miss as the line under `next` (RoutineListing.last),
 * not the latest mark there is.
 */
export function previousStart(
  routine: Routine,
  before: number,
  options: OccurrenceOptions,
): number | null {
  const starts = occurrenceStarts(
    routine,
    { from: before - NEXT_START_HORIZON_MS, to: before - 1 },
    options,
  );
  return starts.at(-1) ?? null;
}

/** PRD 9.11: an occurrence can be skipped only before its start time. */
export function canSkip(start: number, now: number): boolean {
  return now < start;
}

/** PRD 9.11: an occurrence can be joined from its start until the window closes. */
export function canJoin(occurrence: Pick<RoutineOccurrence, "start" | "joinUntil">, now: number) {
  return now >= occurrence.start && now < occurrence.joinUntil;
}

export interface MissedOptions extends OccurrenceOptions {
  /**
   * The last visit's server time, or null on a first visit, when occurrences
   * are counted from each routine's creation.
   */
  since: number | null;
}

/**
 * The occurrences whose join window closed since the last visit and were not
 * joined (PRD 9.11): the app works them out when it opens. Each is returned
 * with its scheduled start, so it is logged at the time it happened, not when
 * the app noticed. A first visit counts from each routine's creation.
 */
export function missedOccurrences(routine: Routine, options: MissedOptions): RoutineOccurrence[] {
  if (routine.deletedAt !== null) return [];
  const windowMs = options.joinWindowMinutes * MINUTE_MS;
  const since = options.since;
  const from =
    since === null
      ? activeFrom(routine)
      : Math.max(activeFrom(routine), since - MISSED_LOOKBACK_MS);
  if (from > options.now) return [];
  return occurrenceStarts(routine, { from, to: options.now }, options, Number.POSITIVE_INFINITY)
    .filter(
      (start) =>
        start + windowMs <= options.now &&
        (since === null || start + windowMs > since - MISSED_LOOKBACK_MS),
    )
    .map((start) => occurrenceAt(routine, start, options));
}
