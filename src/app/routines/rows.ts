import type { RoutineApi, RoutineListing } from "~/lib/routines/api";
import type { RoutineOccurrence } from "~/lib/routines/occurrences";
import type { Routine } from "~/lib/routines/routine";
import { choicesFromRule, describeRepeat, formatWhen } from "~/lib/routines/schedule";
import type { SessionSetup } from "../dashboard/types";
import { MODES, PLACES } from "../session-setup/setup";

/** Everything one row of the routines page says (PRD 9.11). */
export interface RoutineRow {
  listing: RoutineListing;
  routine: Routine;
  /** In its join window now: the ink line and Join. */
  due: boolean;
  /** Whole minutes left in the join window, when due. */
  closesIn: number | null;
  /** The next start in words, or "Now" while due. */
  nextText: string;
  /** The skip or miss before it, e.g. "Missed Thu 07:00". */
  lastText: string | null;
  /** The repeat in words, without the time. */
  repeatText: string;
  /** "25 min · Focused · This device". */
  setupText: string;
}

/** True while the next occurrence is in its join window. */
export function isDue(listing: RoutineListing, now: number): boolean {
  const next = listing.next;
  return next !== null && now >= next.start && now < next.joinUntil;
}

/**
 * The listing as one row. The state is worked out from `now` rather than
 * the listing's snapshot, so a page left open starts and ends Join on time.
 */
export function routineRow(listing: RoutineListing, now: number): RoutineRow {
  const { routine, next } = listing;
  const due = isDue(listing, now);
  const closesIn = due && next ? Math.max(1, Math.ceil((next.joinUntil - now) / 60_000)) : null;
  const zone = routine.schedule.timeZone;
  const nextText =
    next === null ? "No sessions left" : due ? "Now" : formatWhen(next.start, zone, now);
  const setup = [
    `${routine.minutes}\u00A0min`,
    routine.mode ? MODES[routine.mode].label : undefined,
    PLACES[routine.where === "on-screen" ? "device" : "offline"].label,
  ]
    .filter(Boolean)
    .join(" · ");

  return {
    listing,
    routine,
    due,
    closesIn,
    nextText,
    lastText: lastText(listing),
    repeatText: describeRepeat(choicesFromRule(routine.schedule)),
    setupText: setup,
  };
}

/** The occurrence before the next, in a few words: "Skipped Sat 18:00". */
function lastText(listing: RoutineListing): string | null {
  const last = listing.last;
  if (!last) return null;
  const kind = last.kind === "routine-skipped" ? "Skipped" : "Missed";
  const zone = listing.routine.schedule.timeZone;
  const parts = new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: zone,
  }).formatToParts(last.start);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((candidate) => candidate.type === type)?.value ?? "";
  return `${kind} ${part("weekday")} ${part("hour")}:${part("minute")}`;
}

/**
 * Due first, then by next start, with a routine that has no sessions left
 * last. Equal starts keep the store's order, which is stable in V8.
 */
export function sortRows(rows: readonly RoutineRow[]): RoutineRow[] {
  return [...rows].sort((a, b) => {
    if (a.due !== b.due) return a.due ? -1 : 1;
    const aStart = a.listing.next?.start ?? Number.POSITIVE_INFINITY;
    const bStart = b.listing.next?.start ?? Number.POSITIVE_INFINITY;
    if (aStart !== bStart) return aStart - bStart;
    return a.routine.name.localeCompare(b.routine.name);
  });
}

/** The routine occurrence as a session's setup, unchanged (PRD 9.11). */
export function occurrenceSetup(occurrence: RoutineOccurrence): SessionSetup {
  return {
    goal: occurrence.goal,
    where: occurrence.where === "on-screen" ? "device" : "offline",
    minutes: occurrence.minutes,
    mode: occurrence.mode ?? undefined,
    keyNames: [...occurrence.keyNames],
  };
}

/** True when the API would let this occurrence be joined right now. */
export function joinable(api: RoutineApi, listing: RoutineListing, now: number): boolean {
  const next = listing.next;
  return next !== null && api.canJoin(next, now);
}
