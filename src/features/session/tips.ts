import type { InfoTipContent } from "../../shared/InfoTip";
import type { SessionMode } from "../dashboard/types";
import type { SessionSetup } from "./types";

/**
 * Every info tip's words for the session screens, in one place so the
 * owner can review them: what the thing is and why it matters, in a
 * sentence or two or a few named lines, at most about 200 characters.
 * Tips go only where the label alone isn't clear; Buddy's own words are
 * never repeated in a tip.
 */

const MODE_LINE: Record<SessionMode, readonly [string, string]> = {
  relaxed: ["Relaxed", "never nudges"],
  focused: ["Focused", "nudges after 2 minutes off task"],
  "locked-in": ["Locked in", "nudges sooner"],
};

/** The facts under the goal: one line per fact this session shows. */
export function factsTip(setup: SessionSetup): InfoTipContent {
  const time = { label: `${setup.minutes} min`, text: "a check-in point, not a deadline" };
  if (setup.where === "offline") {
    return {
      items: [time, { label: "Not watching", text: "offline; Buddy only keeps time" }],
    };
  }
  const [label, text] = MODE_LINE[setup.mode ?? "relaxed"];
  return {
    items: [
      time,
      { label: "This screen", text: "Buddy reads your screen on this computer" },
      { label, text },
    ],
  };
}

/** Continue, after ending early. An on-screen session has to share again. */
export function continueTip(where: SessionSetup["where"]): InfoTipContent {
  return {
    items: [
      {
        label: "Continue",
        text:
          where === "offline"
            ? "picks up the time that was left"
            : "picks up the time that was left; Buddy asks for your whole screen again first",
      },
      { label: "End", text: "closes this session as not completed" },
    ],
  };
}

export const SESSION_TIPS = {
  music: {
    text: "Soft background music while you work. Changing it here lasts for this session only; your usual choice is in Settings.",
  },
  plan: {
    text: "How you'll go about the task, in a sentence or two. Buddy only uses it to talk with you: it never changes how the session is judged, and it is never saved.",
  },
  listening: {
    lead: "Your voice becomes words on this computer. The words aren't shown; Buddy's reply tells you what it heard.",
    items: [
      { label: "Stop", text: "sends what you said to Buddy" },
      { label: "Cancel", text: "or Escape throws it away" },
    ],
  },
  share: {
    text: "Chrome will ask what to share. Choose Entire screen: Buddy can't work from a window or a tab. Your screen is read on this computer, and no picture of it is ever sent.",
  },
  watchingFor: {
    text: "Words Buddy looks for on your screen to tell if you're on task, made from your goal.",
  },
  emoji: {
    lead: "The small face on Buddy shows what Buddy sees on your screen.",
    items: [
      { label: "Calm", text: "you're on task" },
      { label: "Curious", text: "something looks off task" },
      { label: "Thinking", text: "you seem to have drifted" },
      { label: "Talking", text: "Buddy is nudging you" },
    ],
  },
  buddyWindow: {
    text: "A small window that stays on top of your other apps, with Buddy, the timer and End. Chrome doesn't always open it by itself, so this button does.",
  },
  ribbon: {
    lead: "The session as Buddy saw it, start to end. It is never saved.",
    items: [
      { label: "On task", text: "your screen matched your goal" },
      { label: "Off task", text: "something else was on screen" },
      { label: "Idle", text: "the screen didn't change; you may have been reading" },
    ],
  },
  blocker: {
    text: "Say what stopped you, in your own words. Buddy uses it to reply and to offer a next step. Your answer is never saved.",
  },
  extend: {
    items: [
      { label: "Extend", text: "adds time to this session, up to 4 hours in all" },
      { label: "End", text: "closes this session as not completed" },
    ],
  },
  cap: {
    text: "One session can run for 4 hours in all, extensions included. This one is there, so it can only end. You can start a new session from the dashboard.",
  },
  awards: {
    text: "Awards mark milestones, like a first session or a streak. Once earned they are never taken away. Achievements shows them all, and what's left to earn.",
  },
  guest: {
    text: "As a guest, your sessions and streaks live only in this browser. Signing in with Google keeps them safe and on every device.",
  },
} as const satisfies Record<string, InfoTipContent>;
