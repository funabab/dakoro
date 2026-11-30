import { addDays, dayRange, isoDay, weekdayOf, type ZoneLike, zoneAt } from "./dates";
import type { CheckInDay, CheckInSummary, ProgressSession } from "./types";

/**
 * The daily check-in graph and the streak (PRD 9.13).
 *
 * Only completed sessions light a day. Missed, skipped, unfinished,
 * interrupted and technical-issue sessions never appear on the graph. Today
 * never breaks a streak until it ends, so a run ending today or yesterday is
 * the current streak; awards use the longest run ever, because awards are
 * never taken away (PRD B.1).
 *
 * A session belongs to the calendar day of its server `endedAt` in the
 * recorded zone: that is the moment it became a completion. A session that
 * crosses midnight check-ins the day it completed.
 */

/** Completed sessions per day, in the recorded zone. */
export function countCompletedDays(
  sessions: readonly ProgressSession[],
  timeZone: ZoneLike,
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const session of sessions) {
    if (session.outcome !== "completed") continue;
    if (!Number.isFinite(session.endedAt)) continue;
    const day = isoDay(session.endedAt, timeZone);
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  return counts;
}

export function doneToday(counts: ReadonlyMap<string, number>, today: string): boolean {
  return (counts.get(today) ?? 0) > 0;
}

/**
 * Consecutive check-in days, ending today or, while today is still empty,
 * yesterday. A day with no completion after that run ends it.
 */
export function currentStreak(counts: ReadonlyMap<string, number>, today: string): number {
  const start = doneToday(counts, today)
    ? today
    : doneToday(counts, addDays(today, -1))
      ? addDays(today, -1)
      : null;
  if (start === null) return 0;
  let length = 0;
  let day = start;
  while ((counts.get(day) ?? 0) > 0) {
    length += 1;
    day = addDays(day, -1);
  }
  return length;
}

/** The longest run of consecutive check-in days, ever. */
export function longestStreak(counts: ReadonlyMap<string, number>): number {
  const days = [...counts.entries()]
    .filter(([, count]) => count > 0)
    .map(([day]) => day)
    .sort();
  let longest = 0;
  let run = 0;
  let previous: string | null = null;
  for (const day of days) {
    run = previous !== null && addDays(previous, 1) === day ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = day;
  }
  return longest;
}

/** Check-in days, not necessarily in a row (Show Up). */
export function totalCheckInDays(counts: ReadonlyMap<string, number>): number {
  return [...counts.values()].filter((count) => count > 0).length;
}

/**
 * Weekends (Saturday and Sunday) with a completed session on both days.
 * A Sunday with no completed Saturday does not count, and two Saturdays in a
 * row are two separate weekends.
 */
export function completedWeekends(counts: ReadonlyMap<string, number>): number {
  let weekends = 0;
  for (const [day, count] of counts) {
    if (count <= 0 || weekdayOf(day) !== 0) continue;
    if ((counts.get(addDays(day, -1)) ?? 0) > 0) weekends += 1;
  }
  return weekends;
}

/** The daily counts for the graph, oldest first and ending today. */
export function checkInSeries(
  counts: ReadonlyMap<string, number>,
  today: string,
  days: number,
): CheckInDay[] {
  return dayRange(today, days).map((day) => ({ day, count: counts.get(day) ?? 0 }));
}

export function checkInSummary(
  sessions: readonly ProgressSession[],
  timeZone: ZoneLike,
  today: string,
  days: number,
  now: number = Date.now(),
): CheckInSummary {
  const counts = countCompletedDays(sessions, timeZone);
  return {
    today,
    timeZone: zoneAt(timeZone, now),
    zones: timeZone,
    days: checkInSeries(counts, today, days),
    streak: currentStreak(counts, today),
    longestStreak: longestStreak(counts),
    doneToday: doneToday(counts, today),
  };
}
