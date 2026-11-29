import { buildIcs, calendarFileName, googleCalendarUrl } from "~/lib/routines/calendar";
import type { Routine } from "~/lib/routines/routine";

/**
 * The two calendar actions for one routine (PRD 9.11). This module is
 * imported only when a calendar action is used: the ICS file embeds the
 * zone's VTIMEZONE from `timezones-ical-library`, and that data has no
 * place in the page's first download.
 */

function eventOf(routine: Routine) {
  return {
    id: routine.id,
    name: routine.name,
    goal: routine.goal,
    minutes: routine.minutes,
    schedule: routine.schedule,
  };
}

/** The routine as an ICS file, with a reminder at the start time. */
export function routineCalendarFile(routine: Routine): string {
  return buildIcs(eventOf(routine));
}

/** Downloads that file; a soft failure leaves the page as it was. */
export function downloadRoutineCalendar(routine: Routine): void {
  const blob = new Blob([routineCalendarFile(routine)], {
    type: "text/calendar;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = calendarFileName(routine.name);
  anchor.rel = "noopener";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  // Give the download a moment to start before the blob is freed.
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

/** Google Calendar's "add event" page with this routine filled in. */
export function routineGoogleCalendarUrl(routine: Routine): string {
  return googleCalendarUrl(eventOf(routine));
}

/** Opens that page in a new tab; the link itself carries no account data. */
export function openRoutineGoogleCalendar(routine: Routine): void {
  window.open(routineGoogleCalendarUrl(routine), "_blank", "noopener,noreferrer");
}
