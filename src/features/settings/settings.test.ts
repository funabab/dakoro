import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MUSIC_PRESETS } from "../session/music/presets";
import {
  DEFAULT_SETTINGS,
  SETTINGS_KEYS,
  settingsFromRecord,
  settingsSchema,
  VOICE_SPEED_RATE,
  withSettings,
} from "./settings";

describe("the account's settings (PRD 9.15)", () => {
  it("defaults to what the PRD says", () => {
    expect(DEFAULT_SETTINGS).toMatchObject({
      theme: "system",
      reduceMotion: "system",
      speaksAloud: true,
      voiceSpeed: "normal",
      captions: true,
      defaultMode: "relaxed",
      defaultMinutes: 25,
      extensionMinutes: 10,
      autoPip: true,
      music: false,
      musicTrack: "lounge",
      notificationSound: true,
      modelLoading: "eager",
      modelUnloading: "never",
    });
    expect(settingsSchema.parse(DEFAULT_SETTINGS)).toEqual(DEFAULT_SETTINGS);
  });

  it("reads an account with no settings as the defaults", () => {
    expect(settingsFromRecord(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(settingsFromRecord(null)).toEqual(DEFAULT_SETTINGS);
    expect(settingsFromRecord("dark")).toEqual(DEFAULT_SETTINGS);
  });

  it("keeps every good value and replaces only a bad one with its default", () => {
    const read = settingsFromRecord({
      theme: "dark",
      defaultMinutes: 45,
      musicTrack: "plucks",
      extensionMinutes: 600,
      unloadAfterMinutes: 0,
      voice: "",
      somethingOld: true,
    });
    expect(read.theme).toBe("dark");
    expect(read.defaultMinutes).toBe(45);
    expect(read.musicTrack).toBe("lounge");
    expect(read.extensionMinutes).toBe(10);
    expect(read.unloadAfterMinutes).toBe(15);
    expect(read.voice).toBe("default");
    // An unknown key is dropped, never written back.
    expect(Object.keys(read).sort()).toEqual([...SETTINGS_KEYS].sort());
  });

  it("refuses a change that would not pass the rules", () => {
    expect(() => withSettings(DEFAULT_SETTINGS, { unloadAfterMinutes: 0 })).toThrow();
    expect(() => withSettings(DEFAULT_SETTINGS, { musicVolume: 101 })).toThrow();
    expect(() => withSettings(DEFAULT_SETTINGS, { defaultMinutes: 4 })).toThrow();
    expect(withSettings(DEFAULT_SETTINGS, { unloadAfterMinutes: 1 }).unloadAfterMinutes).toBe(1);
  });

  it("offers the three tracks the app ships", () => {
    for (const track of MUSIC_PRESETS) {
      expect(withSettings(DEFAULT_SETTINGS, { musicTrack: track }).musicTrack).toBe(track);
    }
  });

  it("plays Slower below and Faster above the recorded speed", () => {
    expect(VOICE_SPEED_RATE.normal).toBe(1);
    expect(VOICE_SPEED_RATE.slower).toBeLessThan(1);
    expect(VOICE_SPEED_RATE.faster).toBeGreaterThan(1);
  });

  it("has every key in firestore.rules, so no setting is refused or left unchecked", () => {
    const rules = readFileSync("firestore.rules", "utf8");
    const block = rules.slice(rules.indexOf("function isValidSettings"));
    const list = block.slice(block.indexOf("hasOnly(["), block.indexOf("])"));
    const keys = [...list.matchAll(/'([A-Za-z]+)'/g)].map((match) => match[1]);
    expect(keys.sort()).toEqual([...SETTINGS_KEYS].sort());
    for (const key of SETTINGS_KEYS) {
      expect(block, `isValidSettings checks ${key}`).toContain(`'${key}' in s`);
    }
  });
});
