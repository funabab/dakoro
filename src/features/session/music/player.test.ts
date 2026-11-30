import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeAudio } from "#test/fake-audio";
import manifest from "../../../assets/music/tracks.generated.json";
import {
  createMusicPlayer,
  DEFAULT_MUSIC_PRESET,
  FADE,
  MUSIC_PRESETS,
  OVERLAP,
  volumeFor,
} from "./player";

const nth = (index: number) => FakeAudio.made[index] as FakeAudio;

beforeEach(() => {
  FakeAudio.made = [];
  vi.stubGlobal("Audio", FakeAudio);
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the calming music player", () => {
  it("has a rendered file for every preset", () => {
    expect(Object.keys(manifest.tracks)).toEqual([...MUSIC_PRESETS]);
    for (const track of Object.values(manifest.tracks)) {
      // 3 to 5 minutes, about -20 LUFS, true peak at or under -1 dBTP.
      expect(track.seconds).toBeGreaterThanOrEqual(180);
      expect(track.seconds).toBeLessThanOrEqual(300);
      expect(Math.abs(track.lufs + 20)).toBeLessThanOrEqual(0.7);
      expect(track.peak).toBeLessThanOrEqual(-1);
    }
  });

  it("starts with Lounge until Settings offers the other tracks", () => {
    expect(DEFAULT_MUSIC_PRESET).toBe("lounge");
  });

  it("makes no audio element until the music is switched on", () => {
    const player = createMusicPlayer();
    player.setVolume(60);
    expect(FakeAudio.made).toHaveLength(0);
    player.play("lounge");
    expect(FakeAudio.made).toHaveLength(1);
    expect(nth(0).src).toContain("lounge");
    expect(nth(0).paused).toBe(false);
  });

  it("fades in to the chosen volume", () => {
    const player = createMusicPlayer();
    player.setVolume(100);
    player.play("trio");
    expect(nth(0).volume).toBe(0);
    vi.advanceTimersByTime(FADE * 1000 + 100);
    expect(nth(0).volume).toBeCloseTo(1);
    player.setVolume(40);
    expect(nth(0).volume).toBeCloseTo(volumeFor(40));
  });

  it("starts the next copy over the ringing end, then lets the old one go", () => {
    const player = createMusicPlayer();
    player.play("lounge");
    vi.advanceTimersByTime(FADE * 1000 + 100);
    nth(0).reach(240 - OVERLAP - 1);
    expect(FakeAudio.made).toHaveLength(1);
    nth(0).reach(240 - OVERLAP + 0.1);
    nth(0).reach(240 - OVERLAP + 0.4);
    // One new copy, at full level straight away: the old one fades itself.
    expect(FakeAudio.made).toHaveLength(2);
    expect(nth(1).volume).toBeCloseTo(nth(0).volume);
    expect(player.elements).toBe(2);
    nth(0).onended?.();
    expect(player.elements).toBe(1);
    expect(nth(0).src).toBe("");
    expect(nth(0).loads).toBe(1);
  });

  it("lets go of everything after stop, and at once on close", () => {
    const player = createMusicPlayer();
    player.play("trio");
    vi.advanceTimersByTime(FADE * 1000 + 100);
    player.stop();
    expect(player.playing).toBeUndefined();
    expect(nth(0).paused).toBe(false);
    vi.advanceTimersByTime(FADE * 1000 + 100);
    expect(nth(0).paused).toBe(true);
    expect(nth(0).src).toBe("");
    expect(player.elements).toBe(0);
    expect(vi.getTimerCount()).toBe(0);

    player.play("guitar");
    player.close();
    expect(nth(1).src).toBe("");
    expect(player.elements).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("changes preset by fading the old one out under the new one", () => {
    const player = createMusicPlayer();
    player.play("trio");
    vi.advanceTimersByTime(FADE * 1000 + 100);
    player.play("guitar");
    expect(player.elements).toBe(2);
    vi.advanceTimersByTime(FADE * 1000 + 100);
    expect(player.elements).toBe(1);
    expect(nth(0).src).toBe("");
    expect(nth(1).src).toContain("guitar");
    // The copy that is leaving never hands over to a new one.
    nth(0).reach(239);
    expect(FakeAudio.made).toHaveLength(2);
  });
});
