import { TZDate } from "@date-fns/tz";
import { env } from "~/config/runtime";
import { createRoutineApi, type RoutineApi } from "~/lib/routines/api";
import { createFirestoreRoutineStore } from "~/lib/routines/firestore-routines";
import { appClock } from "../../lib/clock";

/**
 * What the routines screen needs from the app around it: the typed API over
 * Firestore (PRD 9.11), the trusted clock (TECH-STACK 8.1) and today's day
 * in the user's recorded zone.
 *
 * `now` is the app's trusted clock, never the device's. It decides which
 * occurrence is due and which day a new routine starts; stored times still
 * come from Firestore's servers.
 */
export const routinesClock = appClock;

export function createAppRoutineApi(uid: string, timeZone: string): RoutineApi {
  return createRoutineApi({
    store: createFirestoreRoutineStore({ getUserId: () => uid }),
    now: appClock.now,
    timeZone,
    joinWindowMinutes: env.VITE_JOIN_WINDOW_MINUTES,
    maxSessionMinutes: env.VITE_MAX_SESSION_MINUTES,
  });
}

/** Today's date in a zone, as the editor's "YYYY-MM-DD". */
export function todayInZone(now: number, timeZone: string): string {
  const date = new TZDate(now, timeZone);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}
