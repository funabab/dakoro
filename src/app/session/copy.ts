import type { SessionMode } from "../dashboard/types";
import type { SessionSetup } from "./types";

/** Only said when notifications are off; they are optional (owner, round 5). */
export const NOTIFICATIONS_OFF_LINE =
  "Notifications are off, so I can't reach you outside this tab if my window is closed.";

export const WRONG_SURFACE_LINE = "I need your whole screen, not a window or a tab.";
export const SHARE_CANCELLED_LINE =
  "I need your whole screen to watch. Share screen when you're ready.";
export const GETTING_READY_LINE = "Getting Buddy ready on this computer";
export const SHARE_LOADING_LINE = "One moment. I'm getting ready to read your screen.";

/** Buddy's end line when the intro is done and an offline session waits for Start. */
export const READY_FOR_START_LINE = "Press Start when you're ready.";

/**
 * After Continue, before the whole screen is shared again (PRD 9.7): this
 * step is a re-share, not a second intro, and the clock keeps the time that
 * is left.
 */
export function continueShareLine(minutes: number) {
  const left = minutes === 1 ? "1 minute" : `${minutes} minutes`;
  return `Share your whole screen again and we'll pick up with ${left} left.`;
}

/** The end flow (PRD 9.7). */
export const OFFLINE_ASK_LINE = "Time's up. Did you finish?";
export const NO_NETWORK_LINE = "I can't check this one while you're offline. Did you finish?";
export const INTERRUPTED_LINE =
  "I didn't hear back, so I closed this session as interrupted. It doesn't count for or against you.";
export const TECHNICAL_LINE = "A technical issue stopped this session. It won't count against you.";
export const SAVED_OFFLINE_LINE = "I'll save this as soon as you're back online.";
export const SAVE_FAILED_LINE = "This session couldn't be saved yet.";
export const SAVING_LINE = "Saving this session…";
export const CANCELLED_LINE = "Nothing was recorded.";

/** Buddy only names the input methods that exist (PRD 9.4). */
function how(voice: boolean) {
  return voice ? "Type it or tap the mic." : "Type it in the message box.";
}

/** The build's nudge time, in the words Buddy would say. */
function nudgeTime(seconds: number) {
  const whole = Math.max(1, Math.round(seconds));
  if (whole < 60 || whole % 60 !== 0) {
    return `${whole} ${whole === 1 ? "second" : "seconds"}`;
  }
  const minutes = whole / 60;
  return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
}

function modeLine(mode: SessionMode, focusedOffTaskSeconds: number) {
  switch (mode) {
    case "relaxed":
      return "I stay quiet in Relaxed, so no nudges.";
    case "locked-in":
      return "In Locked in, I speak up sooner when you drift.";
    default:
      return `In Focused, I speak up after ${nudgeTime(focusedOffTaskSeconds)} off task.`;
  }
}

/**
 * Buddy's hello for the intro (PRD 9.4). On-screen covers the privacy model
 * and the chosen mode; offline says it isn't watching anything. The privacy
 * line is exact (PRD 8.4, 9.7): screenshots stay on the device, but a short
 * text log of what Buddy saw goes to the cloud judge at the end. When the
 * browser has no notification permission, Buddy also says what that costs
 * (owner, round 5).
 */
export function buddyIntro(
  setup: SessionSetup,
  voice: boolean,
  notificationsOff: boolean,
  focusedOffTaskSeconds: number,
) {
  const reach = notificationsOff ? ` ${NOTIFICATIONS_OFF_LINE}` : "";
  const plan = `What's your plan? ${how(voice)}`;
  if (setup.where === "offline") {
    return `Hi, I'm Buddy. I'm not watching anything this time, just keeping time.${reach} ${plan}`;
  }
  return `Hi, I'm Buddy. I read your screen on this computer. Screenshots never leave it; only a short text note of what I saw goes to check the session at the end. ${modeLine(
    setup.mode ?? "relaxed",
    focusedOffTaskSeconds,
  )}${reach} ${plan}`;
}
