import guitar from "../../../assets/music/guitar.webm?no-inline";
import lounge from "../../../assets/music/lounge.webm?no-inline";
import manifest from "../../../assets/music/tracks.generated.json";
import trio from "../../../assets/music/trio.webm?no-inline";
import type { MusicPreset } from "./presets";

/**
 * The calming music player (PRD 9.17). The pieces are rendered ahead of
 * time and shipped as WebM files; here they are only streamed through
 * `<audio>` elements, which decode a few seconds at a time. Nothing is
 * synthesised or decoded into memory, so the CPU and memory stay with the
 * on-device models (owner). No element exists, and no byte is fetched,
 * until the music is switched on, and everything is let go when it stops.
 *
 * Each file ends with a few seconds in which its last notes ring out.
 * When a copy reaches that point the next copy starts from the top, so
 * the end sounds over the beginning as any phrase sounds over the next,
 * and there is no seam to hear. Two elements exist only for those few
 * seconds.
 */

export {
  DEFAULT_MUSIC_PRESET,
  isMusicPreset,
  MUSIC_PRESETS,
  type MusicPreset,
} from "./presets";

const FILES: Record<MusicPreset, string> = { lounge, trio, guitar };

/** Seconds at the end of every file that play over the next copy's start. */
export const OVERLAP: number = manifest.overlap;
/** Seconds the music takes to come in, and to go when stopped or changed. */
export const FADE = 0.8;
const STEP = 0.05;

/**
 * The element volume for a setting of 0 to 100. The files are at -20 LUFS;
 * the curve makes equal moves of the slider sound like equal changes, and
 * puts the default of 40 at a quarter of full scale (about -32 LUFS).
 */
export function volumeFor(setting: number): number {
  return (Math.min(100, Math.max(0, setting)) / 100) ** 1.5;
}

export type MusicPlayer = {
  /**
   * Starts a preset, or changes to it. Must follow a click or key press
   * the first time (Chrome's autoplay rule).
   */
  play: (preset: MusicPreset) => void;
  /** Fades out, then lets go of every element and what it had buffered. */
  stop: () => void;
  /** 0 to 100, as in Settings. */
  setVolume: (setting: number) => void;
  /** Lets go of everything at once, for when the session ends. */
  close: () => void;
  readonly playing: MusicPreset | undefined;
  /** How many audio elements exist right now (for the preview and tests). */
  readonly elements: number;
  /** Where the newest copy is, in seconds, and how long the file is. */
  position: () => { at: number; of: number } | undefined;
  /** Jumps to `seconds` before the next copy starts, to hear the join. */
  skipToJoin: (seconds: number) => void;
};

type Copy = { audio: HTMLAudioElement; level: number; target: number; onTime: () => void };

export function createMusicPlayer(): MusicPlayer {
  const copies = new Set<Copy>();
  let playing: MusicPreset | undefined;
  let volume = volumeFor(40);
  let fading: ReturnType<typeof setInterval> | undefined;

  const apply = (copy: Copy) => {
    copy.audio.volume = volume * copy.level;
  };

  /** Empties an element so Chrome drops its buffers and its connection. */
  function release(copy: Copy) {
    copies.delete(copy);
    copy.audio.removeEventListener("timeupdate", copy.onTime);
    copy.audio.onended = null;
    copy.audio.pause();
    copy.audio.removeAttribute("src");
    copy.audio.load();
  }

  /** Moves every copy towards its target level; stops when all are there. */
  function fade() {
    if (fading) return;
    fading = setInterval(() => {
      let moving = false;
      for (const copy of copies) {
        const change =
          Math.sign(copy.target - copy.level) *
          Math.min(STEP / FADE, Math.abs(copy.target - copy.level));
        copy.level += change;
        apply(copy);
        if (copy.level <= 0 && copy.target === 0) release(copy);
        else if (copy.level !== copy.target) moving = true;
      }
      if (!moving) {
        clearInterval(fading);
        fading = undefined;
      }
    }, STEP * 1000);
  }

  function start(preset: MusicPreset, level: number) {
    const audio = new Audio();
    const copy: Copy = { audio, level, target: 1, onTime: () => undefined };
    let handedOver = false;
    copy.onTime = () => {
      // The last notes are ringing out: start the next copy over them.
      if (handedOver || copy.target === 0 || playing !== preset) return;
      if (audio.duration - audio.currentTime > OVERLAP) return;
      handedOver = true;
      start(preset, 1);
    };
    audio.addEventListener("timeupdate", copy.onTime);
    audio.onended = () => release(copy);
    audio.preload = "auto";
    audio.src = FILES[preset];
    copies.add(copy);
    apply(copy);
    audio.play().catch(() => {
      // Not allowed yet (no click so far) or the file failed: stay silent.
      release(copy);
      if (copies.size === 0) playing = undefined;
    });
    if (level < 1) fade();
  }

  function leave() {
    for (const copy of copies) copy.target = 0;
    if (copies.size > 0) fade();
  }

  return {
    play: (preset) => {
      if (playing === preset) return;
      leave();
      playing = preset;
      start(preset, 0);
    },
    stop: () => {
      playing = undefined;
      leave();
    },
    setVolume: (setting) => {
      volume = volumeFor(setting);
      for (const copy of copies) apply(copy);
    },
    close: () => {
      playing = undefined;
      clearInterval(fading);
      fading = undefined;
      for (const copy of [...copies]) release(copy);
    },
    get playing() {
      return playing;
    },
    get elements() {
      return copies.size;
    },
    position: () => {
      const audio = [...copies].at(-1)?.audio;
      return audio ? { at: audio.currentTime, of: audio.duration || 0 } : undefined;
    },
    skipToJoin: (seconds) => {
      const audio = [...copies].at(-1)?.audio;
      if (audio?.duration) audio.currentTime = Math.max(0, audio.duration - OVERLAP - seconds);
    },
  };
}
