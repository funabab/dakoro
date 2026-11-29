import type { BuddyAvatarChoice } from "../buddy/avatar";
import type { SessionMode } from "../dashboard/types";

/** Everything Settings holds (PRD 9.15). Saved to the account. */
export interface Settings {
  theme: "system" | "light" | "dark";
  /** "system" follows the device; "always" calms motion whatever it says. */
  reduceMotion: "system" | "always";
  name: string;
  avatar: BuddyAvatarChoice;
  voice: string;
  speaksAloud: boolean;
  voiceSpeed: "slower" | "normal" | "faster";
  showWords: boolean;
  mode: SessionMode;
  minutes: number;
  extension: number;
  autoPip: boolean;
  music: boolean;
  /** 0 to 100. */
  musicVolume: number;
  notificationSound: boolean;
  modelLoading: "eager" | "on-start";
  modelUnloading: "never" | "after-unused";
  /** Minutes unused before unloading, at least 1. */
  unloadAfter: number;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: "system",
  reduceMotion: "system",
  name: "",
  avatar: { kind: "eri" },
  voice: "v01",
  speaksAloud: true,
  voiceSpeed: "normal",
  showWords: true,
  mode: "relaxed",
  minutes: 25,
  extension: 10,
  autoPip: true,
  music: false,
  musicVolume: 40,
  notificationSound: true,
  modelLoading: "eager",
  modelUnloading: "never",
  unloadAfter: 15,
};

/** The recorded time zone and when it may next change (PRD 9.15). */
export interface TimeZoneState {
  /** A named zone, e.g. "Africa/Lagos". */
  zone: string;
  /** The first day a change is allowed again, in words; absent when one is allowed now. */
  lockedUntil?: string;
  /** If changed today: the day after which another change is allowed, in words. */
  nextAfterChange: string;
}

export type NotificationStatus = "on" | "off" | "blocked";

/** One on-device model in this browser (PRD 9.15). */
export interface ModelState {
  id: "nano" | "voice" | "speech";
  name: string;
  /** What it is for, in a few words. */
  use: string;
  status: "ready" | "missing" | "downloading" | "failed";
  /** 0 to 1, while downloading. */
  fraction?: number;
}

export type Account = { kind: "guest" } | { kind: "google"; name: string; email: string };

export const SETTINGS_SECTIONS = [
  "appearance",
  "time-zone",
  "buddy",
  "sessions",
  "notifications",
  "models",
  "account",
] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

/**
 * Buddy's voices. Stand-in names for the design slice: the real list is
 * the 37 English voices the Phonon model ships with, read from its SDK.
 */
export const VOICES: readonly { id: string; name: string; tone: string }[] = [
  "Amber:Warm",
  "Arlo:Calm",
  "Bea:Bright",
  "Callum:Low",
  "Cleo:Clear",
  "Dara:Soft",
  "Eli:Even",
  "Fern:Gentle",
  "Gus:Steady",
  "Hana:Light",
  "Idris:Deep",
  "Juno:Lively",
  "Kit:Crisp",
  "Lena:Warm",
  "Milo:Easy",
  "Nia:Bright",
  "Otis:Low",
  "Pia:Clear",
  "Quinn:Even",
  "Remy:Soft",
  "Sage:Calm",
  "Tess:Lively",
  "Uma:Gentle",
  "Vik:Steady",
  "Wren:Light",
  "Xan:Crisp",
  "Yara:Warm",
  "Zed:Deep",
  "Ada:Clear",
  "Ben:Easy",
  "Cora:Bright",
  "Dev:Calm",
  "Esme:Soft",
  "Finn:Even",
  "Gia:Lively",
  "Hal:Low",
  "Ivy:Gentle",
].map((entry, index) => {
  const [name = "", tone = ""] = entry.split(":");
  return { id: `v${String(index + 1).padStart(2, "0")}`, name, tone };
});
