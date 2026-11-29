import type { ProgressSession } from "./types";

/**
 * How long a session really lasted, in whole minutes, for awards (PRD B.1).
 *
 * The record holds the planned length (the chosen minutes plus every
 * extension) and the time the timed part actually ran. The honest length is
 * the smaller of the two: a session ended early counts only the time it ran,
 * and the minutes spent deciding at the end flow never count, because the
 * machine stops the worked time the moment the end flow begins. The worked
 * time is stored on the record (`workedMinutes`) from the monotonic clock, so
 * the moment the save lands cannot inflate it.
 */
export function sessionLengthMinutes(
  session: Pick<ProgressSession, "durationMinutes" | "extensionsMinutes" | "workedMinutes">,
): number {
  const planned = Math.max(
    0,
    Math.round(session.durationMinutes) +
      session.extensionsMinutes.reduce(
        (sum, minutes) => sum + (Number.isFinite(minutes) ? minutes : 0),
        0,
      ),
  );
  const worked = Number.isFinite(session.workedMinutes) ? Math.max(0, session.workedMinutes) : 0;
  return Math.max(0, Math.min(planned, Math.round(worked)));
}

/** True when the session counts towards awards (completed and long enough). */
export function countsForAwards(session: ProgressSession, minMinutes: number): boolean {
  return session.outcome === "completed" && sessionLengthMinutes(session) >= minMinutes;
}
