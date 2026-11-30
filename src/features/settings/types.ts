/** The browser's notification permission, as Settings names it (PRD 9.15). */
export type NotificationStatus = "on" | "off" | "blocked" | "unsupported";

/** One on-device model in this browser (PRD 9.15). */
export interface ModelState {
  id: "nano" | "voice" | "speech";
  name: string;
  /** What it is for, in a few words. */
  use: string;
  /**
   * `unsupported`: this browser can't have it (no on-device speech).
   * `off`: it is here, but the user turned voice input off.
   */
  status: "checking" | "ready" | "missing" | "downloading" | "failed" | "unsupported" | "off";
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

export function isSettingsSection(value: unknown): value is SettingsSection {
  return (SETTINGS_SECTIONS as readonly string[]).includes(value as string);
}
