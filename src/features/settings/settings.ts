import { z } from "zod";
import { MUSIC_PRESETS } from "../session/music/presets";

/**
 * The account's settings (PRD 9.15), stored as `users/{uid}.settings` so they
 * follow the user across devices. The name Buddy calls the user by and
 * Buddy's avatar stay in `users/{uid}.buddy` (PRD 9.1 step 5), and the
 * recorded time zone has its own fields and limits (`time-zone.ts`).
 *
 * This module has no Firebase import, so screens and their tests can read the
 * schema and the defaults without loading the SDK. Each key is checked on its
 * own when a record is read: an unknown or damaged value falls back to its
 * default instead of making the whole account unreadable, and a key added
 * later simply reads as its default on older records. `firestore.rules`
 * repeats the same keys and ranges (`isValidSettings`).
 */

export const THEME_CHOICES = ["system", "light", "dark"] as const;
export const REDUCE_MOTION_CHOICES = ["system", "always"] as const;
export const VOICE_SPEEDS = ["slower", "normal", "faster"] as const;
export const SESSION_MODES = ["relaxed", "focused", "locked-in"] as const;
export const MODEL_LOADING_CHOICES = ["eager", "on-start"] as const;
export const MODEL_UNLOADING_CHOICES = ["never", "after-unused"] as const;
export const VOICE_INPUT_CHOICES = ["on", "off"] as const;
export const SCREEN_READER_CHOICES = ["auto", "cloud"] as const;

/** The voice Phonon uses when a request names none. */
export const DEFAULT_VOICE = "default";
export const VOICE_NAME_MAX = 64;
/** Setup's shortest session, and so the shortest default (PRD 9.4). */
export const DEFAULT_MINUTES_MIN = 5;
/** The rules' cap for any session length; the developers' maximum is lower. */
export const DEFAULT_MINUTES_MAX = 1440;
/** One extension is at most an hour (the rules' `isMinuteList`). */
export const EXTENSION_MINUTES_MAX = 60;
export const UNLOAD_AFTER_MINUTES_MAX = 1440;

const wholeNumber = (min: number, max: number) => z.number().int().min(min).max(max);

const fields = {
  /** Appearance. */
  theme: z.enum(THEME_CHOICES),
  /** "system" follows the device; "always" calms motion whatever it says. */
  reduceMotion: z.enum(REDUCE_MOTION_CHOICES),

  /** Buddy's voice: one of the names the Phonon model ships with. */
  voice: z
    .string()
    .trim()
    .min(1)
    .refine((value) => value.length <= VOICE_NAME_MAX),
  speaksAloud: z.boolean(),
  voiceSpeed: z.enum(VOICE_SPEEDS),
  /** Show Buddy's words while it speaks. */
  captions: z.boolean(),
  /**
   * Whether the user wants voice input. "off" is their Skip on the speech
   * step; whether the mic can work in this browser is a separate, local fact.
   */
  voiceInput: z.enum(VOICE_INPUT_CHOICES),

  /** Session defaults. */
  defaultMode: z.enum(SESSION_MODES),
  defaultMinutes: wholeNumber(DEFAULT_MINUTES_MIN, DEFAULT_MINUTES_MAX),
  /** "More time": the extension Buddy offers at the end time. */
  extensionMinutes: wholeNumber(1, EXTENSION_MINUTES_MAX),
  autoPip: z.boolean(),
  music: z.boolean(),
  musicVolume: wholeNumber(0, 100),
  musicTrack: z.enum(MUSIC_PRESETS),

  /** Notifications. */
  notificationSound: z.boolean(),
  /** The first dashboard visit has asked for the permission (PRD 9.3). */
  notificationsAsked: z.boolean(),

  /** Models and storage. */
  modelLoading: z.enum(MODEL_LOADING_CHOICES),
  modelUnloading: z.enum(MODEL_UNLOADING_CHOICES),
  unloadAfterMinutes: wholeNumber(1, UNLOAD_AFTER_MINUTES_MAX),
  /**
   * How the screen is read (PRD 9.1, 8.2). "auto" uses Gemini Nano wherever
   * the browser has it and the cloud reader where it doesn't. "cloud" is the
   * user's Skip on the Gemini Nano download: the cloud reader in every
   * browser, until they set Gemini Nano up from Settings.
   */
  screenReader: z.enum(SCREEN_READER_CHOICES),
} as const;

export const settingsSchema = z.strictObject(fields);

export type Settings = z.infer<typeof settingsSchema>;
export type SettingsKey = keyof Settings;
export const SETTINGS_KEYS = Object.keys(fields) as SettingsKey[];

/** PRD 9.15's defaults. An account with no stored settings behaves like this. */
export const DEFAULT_SETTINGS: Settings = {
  theme: "system",
  reduceMotion: "system",
  voice: DEFAULT_VOICE,
  speaksAloud: true,
  voiceSpeed: "normal",
  captions: true,
  voiceInput: "on",
  defaultMode: "relaxed",
  defaultMinutes: 25,
  extensionMinutes: 10,
  autoPip: true,
  music: false,
  musicVolume: 40,
  musicTrack: "lounge",
  notificationSound: true,
  notificationsAsked: false,
  modelLoading: "eager",
  modelUnloading: "never",
  unloadAfterMinutes: 15,
  screenReader: "auto",
};

/**
 * The settings a stored record holds, with the default for every key that is
 * missing or doesn't pass its own check. Never throws: a damaged `settings`
 * map costs the user one setting, not their account.
 */
export function settingsFromRecord(value: unknown): Settings {
  const stored =
    typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const settings: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const key of SETTINGS_KEYS) {
    if (!(key in stored)) continue;
    const parsed = fields[key].safeParse(stored[key]);
    if (parsed.success) settings[key] = parsed.data;
  }
  return settings as Settings;
}

/** The current settings with a change applied, checked before it is saved. */
export function withSettings(current: Settings, change: Partial<Settings>): Settings {
  return settingsSchema.parse({ ...current, ...change });
}

/** How much faster or slower Buddy's audio plays for each voice speed. */
export const VOICE_SPEED_RATE: Record<Settings["voiceSpeed"], number> = {
  slower: 0.88,
  normal: 1,
  faster: 1.14,
};
