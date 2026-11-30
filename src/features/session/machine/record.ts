import type { SessionContext, SessionOutcome, SessionRecord, SessionStartRecord } from "./types";

/**
 * The record written when the session starts. The adapter adds the server
 * timestamp for `startedAt` (PRD 10, TECH-STACK 8.1).
 */
export function toSessionStartRecord(context: SessionContext): SessionStartRecord {
  const place = context.place;
  const id = context.sessionId;
  if (place === null || id === null) {
    throw new Error("A session record cannot be built before the session starts");
  }
  return {
    id,
    goal: context.goal,
    keyNames: [...context.keyNames],
    place,
    mode: place === "on-screen" ? context.mode : null,
    durationMinutes: context.durationMinutes,
    routineOccurrenceId: context.routineOccurrenceId,
    planGiven: context.planGiven,
  };
}

/**
 * The record written when the session ends (PRD 9.7). It deliberately leaves
 * out the activity log, the plan, the answer to "What got in the way?" and
 * anything from the screen. The adapter adds the server `endedAt`.
 *
 * `workedMinutes` comes from the machine's own accounting: the planned length
 * minus what is left on the timer. Ending early reduces the remainder at the
 * moment the end flow begins, so the minutes spent answering the judge and
 * the end prompts are never counted (TECH-STACK 8.2).
 */
export function toSessionRecord(context: SessionContext): SessionRecord {
  const start = toSessionStartRecord(context);
  const outcome = context.outcome;
  if (outcome === null) {
    throw new Error("A session outcome must be set before it is recorded");
  }
  const workedMs = Math.max(0, context.plannedMs - context.remainingMs);
  return {
    ...start,
    outcome,
    verdict: context.verdict,
    summary: context.judgeSummary,
    completionSource: context.completionSource,
    extensionsMinutes: [...context.extensionsMinutes],
    // The same 5-second tolerance the progress engine uses: a full session
    // saved a moment before its last second is not one minute short.
    workedMinutes: Math.max(0, Math.floor((workedMs + 5_000) / 60_000)),
    offTaskNudges: context.watch.offTaskNudges,
    idleNudges: context.watch.idleNudges,
    technicalIssue: context.technicalIssue,
  };
}

/** The fields a record may hold; used by tests to prove what is not stored. */
export const SESSION_RECORD_FIELDS = [
  "id",
  "goal",
  "keyNames",
  "place",
  "mode",
  "durationMinutes",
  "routineOccurrenceId",
  "planGiven",
  "outcome",
  "verdict",
  "summary",
  "completionSource",
  "extensionsMinutes",
  "workedMinutes",
  "offTaskNudges",
  "idleNudges",
  "technicalIssue",
] as const;

/** A final outcome that should not create a session record. */
export function isUnrecordedOutcome(outcome: SessionOutcome): boolean {
  return outcome === "cancelled";
}

/** True when an outcome leaves the user's streak untouched (PRD 9.13). */
export function isNeutralOutcome(outcome: SessionOutcome): boolean {
  return outcome === "interrupted" || outcome === "technical-issue";
}
