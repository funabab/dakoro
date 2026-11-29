import type { BuddyReplyInput, NudgeKind, SessionQuestion } from "./types";

/**
 * The fixed lines from PRD 9.6 and 9.7. Buddy's replies and the judge summary
 * come from models; these are the prompts with no model call.
 */
export const NUDGE_LINES: Record<NudgeKind, string> = {
  "off-task": "Looks like you've drifted. Still on it?",
  idle: "Still there?",
};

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
