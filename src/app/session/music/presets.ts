/**
 * The three calming music pieces (PRD 9.15): the owner's small lounge band.
 * Lounge is the default; the owner's track setting picks another. They live
 * apart from the player so the machine's settings type never pulls in an
 * audio asset.
 */
export const MUSIC_PRESETS = ["lounge", "trio", "guitar"] as const;

export type MusicPreset = (typeof MUSIC_PRESETS)[number];

/** Until the owner chooses another track in Settings. */
export const DEFAULT_MUSIC_PRESET: MusicPreset = "lounge";

export function isMusicPreset(value: unknown): value is MusicPreset {
  return MUSIC_PRESETS.includes(value as MusicPreset);
}
