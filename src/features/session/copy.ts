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
/** On screen, once the plan turn is over without a reply from Buddy (Skip). */
export const READY_TO_SHARE_LINE = "Share your whole screen when you're ready.";

/**
 * After Continue, before the whole screen is shared again (PRD 9.7): this
 * step is a re-share, not a second intro, and the clock keeps the time that
 * is left.
 */
/**
 * The time left, in words Buddy can say: "5 minutes", "4 minutes and 26
 * seconds", "40 seconds". The real time, never rounded up to a whole minute:
 * the clock beside it shows the seconds.
 */
export function timeLeftWords(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  const m = minutes === 1 ? "1 minute" : `${minutes} minutes`;
  const s = seconds === 1 ? "1 second" : `${seconds} seconds`;
  if (minutes === 0) return s;
  return seconds === 0 ? m : `${m} and ${s}`;
}

/** The time left as the clock writes it: "4:26". */
export function timeLeftClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export function continueShareLine(left: string) {
  return `Share your whole screen again and we'll pick up with ${left} left.`;
}

/** The end flow (PRD 9.7). */
export const OFFLINE_ASK_LINE = "Time's up. Did you finish?";
/** The same question when the user ended before the time was up. */
export const OFFLINE_EARLY_ASK_LINE = "Did you finish?";
export const NO_NETWORK_LINE = "I can't check this one while you're offline. Did you finish?";
export const INTERRUPTED_LINE =
  "I didn't hear back, so I closed this session as interrupted. It doesn't count for or against you.";
/** An Interrupted session that the cloud model's limit stopped (PRD 9.6). */
export const CLOUD_LIMIT_END_LINE =
  "I had to stop: a technical issue on my side, not your work. This session doesn't count for or against you.";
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
 *
 * On a device without Gemini Nano (`reader: "cloud"`) the privacy line is the
 * other true one, and Buddy does not ask for a plan: nothing a person says
 * to Buddy may go to the cloud, so Buddy does not converse there.
 */
export function buddyIntro(
  setup: SessionSetup,
  voice: boolean,
  notificationsOff: boolean,
  focusedOffTaskSeconds: number,
  reader: "device" | "cloud" = "device",
) {
  const reach = notificationsOff ? ` ${NOTIFICATIONS_OFF_LINE}` : "";
  if (reader === "cloud") {
    // No Gemini Nano here (PRD 8.2, 9.4): Buddy says exactly what is sent,
    // asks for no plan, and tells the person to start when they're ready.
    if (setup.where === "offline") {
      return `Hi, I'm Buddy. I'm not watching anything this time, just keeping time.${reach} Start whenever you're ready.`;
    }
    return `Hi, I'm Buddy. I read the words on your screen on this computer, take out private details I can spot, and send the rest as text to check you're on task. No picture of your screen is ever sent. ${modeLine(
      setup.mode ?? "relaxed",
      focusedOffTaskSeconds,
    )}${reach} Share your screen whenever you're ready.`;
  }
  const plan = `What's your plan? ${how(voice)}`;
  if (setup.where === "offline") {
    return `Hi, I'm Buddy. I'm not watching anything this time, just keeping time.${reach} ${plan}`;
  }
  return `Hi, I'm Buddy. I read your screen on this computer. Screenshots never leave it; only a short text note of what I saw goes to check the session at the end. ${modeLine(
    setup.mode ?? "relaxed",
    focusedOffTaskSeconds,
  )}${reach} ${plan}`;
}
