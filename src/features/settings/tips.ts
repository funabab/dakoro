import type { InfoTipContent } from "../../shared/InfoTip";
import { SETUP_TIPS } from "../session-setup/setup";

/**
 * Settings' info tips, in the approved words (designer rounds 10 and 11,
 * owner 2026-11-29). Mode and How long are session setup's own tips, so the
 * two screens can't drift apart.
 */
export const SETTINGS_TIPS = {
  yourName: {
    text: 'The name Buddy uses when it talks to you during sessions, like "Ready when you are, Tola".',
  },
  avatar: {
    text: "How Buddy looks in sessions and in its small window. Eri, Dakoro's mascot, is the default.",
  },
  voiceSpeed: { text: "How fast Buddy talks. It doesn't change what Buddy says." },
  showWords: {
    text: "Shows what Buddy is saying as text while it talks. Useful with the sound off.",
  },
  mode: SETUP_TIPS.mode,
  howLong: SETUP_TIPS.minutes,
  moreTime: {
    text: "The extra minutes Buddy offers when a session reaches its end. You can still pick another amount then.",
  },
  autoPip: {
    text: "Buddy's small window stays on top of your other apps during a session. Turn this off to open it yourself.",
  },
  notifications: {
    text: "When this tab is in the background and Buddy's window is closed, a notification is the only way Buddy can nudge you.",
  },
  loadModels: {
    text: "Buddy's AI runs on this computer and has to load before a session. Loading when the app opens makes sessions start faster; waiting saves memory until then.",
  },
  unloadModels: {
    text: "Frees memory by unloading Buddy's AI after it has sat unused. It loads again when needed, which takes a moment.",
  },
} as const satisfies Record<string, InfoTipContent>;

/** How this device reads the screen (PRD 8.2), for the row that names it. */
export const READER_TIPS = {
  device: {
    text: "Chrome's built-in AI, Gemini Nano, reads your screen on this computer. Screenshots never leave it; only a short text log goes to check the session at the end.",
  },
  cloud: {
    text: "This browser can't run Chrome's built-in AI. A text reader reads the words on your screen here, private details are taken out, and the rest goes to Google's Gemini as text. No picture is ever sent.",
  },
} as const satisfies Record<"device" | "cloud", InfoTipContent>;

/** The time zone's tip names the developers' change interval (PRD 9.15). */
export function timeZoneTip(intervalDays: number): InfoTipContent {
  const every = intervalDays === 1 ? "once a day" : `once every ${intervalDays} days`;
  return {
    text: `Your days, streak and routines are counted in this time zone. It can change ${every}, and a change starts the next day.`,
  };
}
