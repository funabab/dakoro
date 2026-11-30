import type { ProgressSession, StoredActivityEntry } from "~/lib/progress/types";

/** Fixtures for the progress tests. Not exported from the module's index. */

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;

let sequence = 0;

export function at(year: number, month: number, day: number, hours = 0, minutes = 0): number {
  return Date.UTC(year, month - 1, day, hours, minutes);
}

export function makeSession(
  start: number,
  overrides: Partial<ProgressSession> = {},
): ProgressSession {
  sequence += 1;
  const durationMinutes = overrides.durationMinutes ?? 25;
  const extensions = overrides.extensionsMinutes ?? [];
  const planned = durationMinutes + extensions.reduce((sum, value) => sum + value, 0);
  return {
    id: `session-${sequence}`,
    outcome: "completed",
    place: "on-screen",
    mode: "focused",
    durationMinutes,
    extensionsMinutes: extensions,
    workedMinutes: planned,
    offTaskNudges: 0,
    idleNudges: 0,
    planGiven: false,
    verdict: "done",
    completionSource: "buddy",
    routineOccurrenceId: null,
    technicalIssue: null,
    startedAt: start,
    endedAt: start + planned * MINUTE,
    ...overrides,
  };
}

export function sessionAt(
  day: string,
  minutes = 25,
  overrides: Partial<ProgressSession> = {},
): ProgressSession {
  const [year, month, date] = day.split("-").map(Number);
  return makeSession(Date.UTC(year ?? 1970, (month ?? 1) - 1, date ?? 1, 9, 0), {
    durationMinutes: minutes,
    ...overrides,
  });
}

let entrySequence = 0;

export function makeEntry(
  overrides: Partial<StoredActivityEntry> & Pick<StoredActivityEntry, "kind">,
): StoredActivityEntry {
  entrySequence += 1;
  return {
    id: `entry-${entrySequence}`,
    at: at(2026, 11, 20, 10, 0),
    ...overrides,
  };
}
