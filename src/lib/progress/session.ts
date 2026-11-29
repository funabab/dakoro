import type { ProgressSession } from "./types";

/**
 * How long a session really lasted, in whole minutes, for awards (PRD B.1).
 *
 * The record holds the planned length (the chosen minutes plus every
 * extension) and the two server-stamped ends. The honest length is the
 * smaller of the two: a session ended early counts only the time it ran, and
 * the minutes spent deciding at the end flow never inflate it. A 5-second
 * tolerance covers the timer and the save landing in different milliseconds,
 * so a full session is never one minute short.
 */
export function sessionLengthMinutes(
  session: Pick<ProgressSession, "durationMinutes" | "extensionsMinutes" | "startedAt" | "endedAt">,
): number {
  const planned = Math.max(
    0,
    Math.round(session.durationMinutes) +
      session.extensionsMinutes.reduce(
        (sum, minutes) => sum + (Number.isFinite(minutes) ? minutes : 0),
        0,
      ),
  );
  const elapsedMs = session.endedAt - session.startedAt;
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) return 0;
  const elapsed = Math.floor((elapsedMs + 5_000) / 60_000);
  return Math.max(0, Math.min(planned, elapsed));
}

/** True when the session counts towards awards (completed and long enough). */
export function countsForAwards(session: ProgressSession, minMinutes: number): boolean {
  return session.outcome === "completed" && sessionLengthMinutes(session) >= minMinutes;
}
