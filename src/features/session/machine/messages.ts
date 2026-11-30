import type { BuddyReplyInput, NudgeKind, SessionQuestion } from "./types";

/**
 * The fixed lines from PRD 9.6 and 9.7. Buddy's replies and the judge summary
 * come from models; these are the prompts with no model call.
 */
export const NUDGE_LINES: Record<NudgeKind, string> = {
  "off-task": "Looks like you've drifted. Still on it?",
  idle: "Still there?",
};

/**
 * The same two nudges on a device without Gemini Nano (PRD 9.6). Buddy does
 * not converse there, so it does not ask: it says what it noticed, encourages
 * the person back to the task and names the way out that is always beside it.
 */
export const QUIET_NUDGE_LINES: Record<NudgeKind, string> = {
  "off-task": "I noticed you've drifted. Come back to it when you're ready, or end here.",
  idle: "I noticed it's gone quiet. Pick it back up when you're ready, or end here.",
};

/** The nudge Buddy says: a question where it can converse, a statement where it can't. */
export function nudgeLine(nudge: NudgeKind, conversation: boolean): string {
  return (conversation ? NUDGE_LINES : QUIET_NUDGE_LINES)[nudge];
}

/**
 * What Buddy says when the cloud model's limit stops a session (PRD 9.6).
 * Short, and clear that the fault is not the person's.
 */
export const CLOUD_LIMIT_LINE =
  "I've hit a technical issue and have to stop here. Nothing is wrong with your work.";

export const QUESTION_LINES: Record<SessionQuestion, string> = {
  "did-finish": "Did you finish?",
  "did-i-get-it-wrong": "Did you actually finish, and I got it wrong?",
  "what-got-in-the-way": "What got in the way?",
  "extend-or-end": "Want to extend, or end here?",
  "continue-or-end": "Continue, or end here?",
};

/** The unclear verdict's opening line, before the question. */
export const COULD_NOT_CONFIRM_LINE = "I couldn't confirm whether you finished.";

/**
 * What Buddy says when its on-device reply fails or takes too long. The
 * session must never wait on a model call to end (PRD 9.7).
 */
export const FALLBACK_REPLIES: Record<BuddyReplyInput["kind"], string> = {
  plan: "Thanks for the plan. Let's get started.",
  encouragement: "That's okay. What matters is that you came back. Want to keep going?",
  congratulation: "Well done. You finished your session.",
};
