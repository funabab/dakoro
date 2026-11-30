/**
 * Loads the calendar actions' chunk (`calendar.ts`) away from the page's
 * first download. The promise is kept, so once the chunk is loaded a
 * calendar file or a Google Calendar link works with the connection gone:
 * neither records anything, so neither waits offline (PRD 9.18). A failed
 * load is forgotten, so coming back online can try again.
 */
type CalendarModule = typeof import("./calendar");

export function createCalendarLoader(
  load: () => Promise<CalendarModule> = () => import("./calendar"),
): () => Promise<CalendarModule> {
  let pending: Promise<CalendarModule> | null = null;
  return () => {
    pending ??= load().catch((error: unknown) => {
      pending = null;
      throw error;
    });
    return pending;
  };
}

/** The page's one loader. */
export const loadCalendar = createCalendarLoader();
