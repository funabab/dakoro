import { ALL_DAYS, type Schedule } from "~/lib/routines/schedule";
import { DEFAULT_SETUP } from "../session-setup/setup";

/**
 * Where a new routine starts (PRD 9.11): the session defaults (Relaxed,
 * 25 minutes, this device) and a daily 07:00 from today. The editor opens
 * from these and the user changes any row; the API moves the first
 * occurrence to the next real one when today's 07:00 has passed.
 */
export function newRoutineSchedule(today: string): Schedule {
  return {
    start: today,
    time: "07:00",
    unit: "day",
    every: 1,
    days: ALL_DAYS,
    monthBy: "date",
    end: { kind: "never" },
  };
}

export function newRoutineDefaults(today: string) {
  return {
    where: DEFAULT_SETUP.where,
    minutes: DEFAULT_SETUP.minutes,
    mode: DEFAULT_SETUP.mode,
    schedule: newRoutineSchedule(today),
  };
}
