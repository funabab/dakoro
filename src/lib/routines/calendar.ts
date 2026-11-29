import { createEvent } from "ics";
import { tzlib_get_ical_block } from "timezones-ical-library";
import { firstRuleOccurrence, lastRuleStart, utcStamp } from "./occurrences";
import type { StoredSchedule } from "./schedule";

/**
 * The routine in a calendar (PRD 9.11): an ICS file the user downloads and
 * imports, or Google Calendar's "add event" page with the routine filled in.
 * Both carry the same RFC 5545 rule the app stores, so the calendar and
 * Dakoro's occurrences can't disagree (TECH-STACK 8), and both remind at the
 * start time, because the calendar app does the reminding.
 *
 * Times are written as `DTSTART;TZID=<IANA zone>` with the zone's VTIMEZONE
 * embedded, so the event stays at the routine's recorded-zone time when the
 * user travels, as Dakoro does. The stored rule's `UNTIL` is reset to the UTC
 * instant of the last real occurrence in that zone (RFC 5545 3.3.10): the
 * editor's end date is a wall-clock day, and a fixed `T235959Z` would drop an
 * evening occurrence west of UTC or add a day east of it.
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

/** The zone's VTIMEZONE block and the TZID that block defines. */
function zoneBlock(timeZone: string): { block: string; tzid: string } {
  const [block, tzidLine] = tzlib_get_ical_block(timeZone) as [string, string];
  const tzid = tzidLine.startsWith("TZID=") ? tzidLine.slice("TZID=".length) : "";
  if (!block.startsWith("BEGIN:VTIMEZONE") || tzid.length === 0) {
    throw new Error(`Could not build the time zone block for ${timeZone}.`);
  }
  return { block: block.replace(/\r?\n$/, ""), tzid };
}

/**
 * The stored rule with `UNTIL` as a real UTC instant. `COUNT` rules and rules
 * that never end keep their form; only a wall-clock end day is converted.
 */
function calendarRule(schedule: StoredSchedule, last: number | null): string {
  if (last === null) return schedule.rule;
  return schedule.rule.replace(/(^|;)UNTIL=[^;]+/, `$1UNTIL=${utcStamp(last)}`);
}

/**
 * The downloadable ICS file. `ics` writes the calendar and event; the VALARM
 * is added by hand because the package can't express a trigger of zero minutes
 * before (its duration needs one part above zero), and the VTIMEZONE and
 * TZID-qualified DTSTART because the package writes only floating times.
 */
export function buildIcs(event: CalendarEventInput): string {
  const first = firstRuleOccurrence(event.schedule);
  const [year, month, day] = first.date.split("-").map(Number) as [number, number, number];
  const [hours, minutes] = first.time.split(":").map(Number) as [number, number];
  const { block, tzid } = zoneBlock(event.schedule.timeZone);
  const rule = calendarRule(event.schedule, lastRuleStart(event.schedule));
  const { error, value } = createEvent({
    uid: eventUid(event),
    title: event.name,
    description: event.goal ?? event.name,
    start: [year, month, day, hours, minutes],
    startInputType: "local",
    startOutputType: "local",
    duration: { minutes: event.minutes },
    recurrenceRule: rule,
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
  const dtstart = `${first.date.replaceAll("-", "")}T${first.time.replace(":", "")}00`;

  return value
    .replace(/^DTSTART:[^\r\n]+/m, `DTSTART;TZID=${tzid}:${dtstart}`)
    .replace("BEGIN:VEVENT", `${block}\r\nBEGIN:VEVENT`)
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
 * TECH-STACK 8). Built by hand: `ctz` names the zone so the wall-clock `dates`
 * are read correctly, and `recur` carries the same rule and UTC `UNTIL` as the
 * ICS file.
 */
export function googleCalendarUrl(event: CalendarEventInput): string {
  const first = firstRuleOccurrence(event.schedule);
  const [year, month, day] = first.date.split("-").map(Number) as [number, number, number];
  const [hours, minutes] = first.time.split(":").map(Number) as [number, number];
  const start = new Date(Date.UTC(year, month - 1, day, hours, minutes));
  const end = new Date(start.getTime() + event.minutes * 60_000);
  const stamp = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}Z/g, "");
  const rule = calendarRule(event.schedule, lastRuleStart(event.schedule));
  const { tzid } = zoneBlock(event.schedule.timeZone);
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: event.name,
    dates: `${stamp(start)}/${stamp(end)}`,
    recur: `RRULE:${rule}`,
    ctz: tzid,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
