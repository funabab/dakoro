import { createEvent } from "ics";
import { firstRuleOccurrence } from "./occurrences";
import type { StoredSchedule } from "./schedule";

/**
 * The routine in a calendar (PRD 9.11): an ICS file the user downloads and
 * imports, or Google Calendar's "add event" page with the routine filled in.
 * Both carry the same RFC 5545 rule the app stores, so the calendar and
 * Dakoro's occurrences can't disagree (TECH-STACK 8), and both remind at the
 * start time, because the calendar app does the reminding.
 *
 * Times are written as floating local times (RFC 5545 3.3.5: no TZID and no
 * "Z") with the calendar's zone named in X-WR-TIMEZONE. A floating time keeps
 * 07:00 at 07:00 across daylight saving, where a fixed UTC time would drift;
 * `ics` can't emit a VTIMEZONE block, and a TZID without one wouldn't be valid
 * RFC 5545. The importing calendar already knows the user's zone.
 */

export interface CalendarEventInput {
  /** The routine's Firestore id, used for a stable UID across downloads. */
  id?: string;
  name: string;
  goal?: string;
  minutes: number;
  schedule: StoredSchedule;
}

/** RFC 5545 3.3.11: escape the characters a TEXT value can't carry bare. */
export function escapeIcsText(value: string): string {
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll(";", "\\;")
    .replaceAll(",", "\\,")
    .replaceAll(/\r?\n/g, "\\n");
}

function eventUid(event: CalendarEventInput): string {
  return `${event.id ?? "routine"}@dakoro.app`;
}

/**
 * The downloadable ICS file. `ics` writes the calendar and event; the VALARM
 * is added by hand because the package can't express a trigger of zero
 * minutes before (its duration needs one part above zero), and X-WR-TIMEZONE
 * because the package has no header for it.
 */
export function buildIcs(event: CalendarEventInput): string {
  const first = firstRuleOccurrence(event.schedule);
  const [year, month, day] = first.date.split("-").map(Number) as [number, number, number];
  const [hours, minutes] = first.time.split(":").map(Number) as [number, number];
  const { error, value } = createEvent({
    uid: eventUid(event),
    title: event.name,
    description: event.goal ?? event.name,
    start: [year, month, day, hours, minutes],
    startInputType: "local",
    startOutputType: "local",
    duration: { minutes: event.minutes },
    recurrenceRule: event.schedule.rule,
    calName: "Dakoro routines",
    productId: "-//Dakoro//Routines//EN",
  });
  if (error || value === null) {
    throw new Error(`Could not build the calendar file: ${error?.message ?? "unknown error"}`);
  }

  const alarm = [
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeIcsText(event.name)}`,
    "TRIGGER:PT0S",
    "END:VALARM",
  ].join("\r\n");

  return value
    .replace("BEGIN:VEVENT", `X-WR-TIMEZONE:${event.schedule.timeZone}\r\nBEGIN:VEVENT`)
    .replace("END:VEVENT", `${alarm}\r\nEND:VEVENT`);
}

/** A safe file name: the routine's name, with anything a file system minds removed. */
export function calendarFileName(name: string): string {
  const base =
    name
      .normalize("NFKD")
      .replace(/[^\p{Letter}\p{Number}]+/gu, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "routine";
  return `${base}.ics`;
}

/**
 * Google Calendar's "add event" page with the routine filled in (PRD 9.11,
 * TECH-STACK 8). Built by hand: `ctz` names the user's zone so the floating
 * local times are read correctly, and `recur` carries the same rule as the ICS.
 */
export function googleCalendarUrl(event: CalendarEventInput): string {
  const first = firstRuleOccurrence(event.schedule);
  const [year, month, day] = first.date.split("-").map(Number) as [number, number, number];
  const [hours, minutes] = first.time.split(":").map(Number) as [number, number];
  const start = new Date(Date.UTC(year, month - 1, day, hours, minutes));
  const end = new Date(start.getTime() + event.minutes * 60_000);
  const stamp = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}Z/g, "");
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: event.name,
    dates: `${stamp(start)}/${stamp(end)}`,
    recur: `RRULE:${event.schedule.rule}`,
    ctz: event.schedule.timeZone,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
