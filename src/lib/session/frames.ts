/**
 * Frame maths for screen watching (PRD 9.6, Appendix A). Everything here is
 * pure so the change threshold, the still-screen interval and the downscale
 * sizes can be tested without a screen, a canvas or a browser.
 */

/** The long side of the image Nano reads. Small enough for its input budget. */
export const READ_FRAME_MAX_SIDE = 1024;

/**
 * The long side of the frame whose text is read on a device without Gemini
 * Nano. The text reader is not bound by Nano's input budget, and body text
 * that comes out misspelt at 1024 px is nearly clean at this size.
 */
export const TEXT_FRAME_MAX_SIDE = 1536;

/** The long side of the frame compared every change-check interval. */
export const CHANGE_FRAME_MAX_SIDE = 160;

/** JPEG quality for the frame that goes to Nano. */
export const READ_FRAME_JPEG_QUALITY = 0.7;

/** A channel difference up to this value is compression and cursor noise. */
const CHANNEL_TOLERANCE = 12;

export interface FrameSize {
  width: number;
  height: number;
}

/** A small RGBA frame used only for change detection. */
export interface SmallFrame extends FrameSize {
  data: Uint8ClampedArray;
}

/** Fits a frame into a square of `maxSide`, never scaling it up. */
export function downscaleSize(width: number, height: number, maxSide: number): FrameSize {
  if (!(width > 0) || !(height > 0) || !(maxSide > 0)) return { width: 0, height: 0 };
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * The share of pixels whose colour changed, as a percentage. Alpha is ignored
 * because a screen frame is opaque. `100` means a different sized frame, which
 * can only be a new share and counts as a full change.
 */
export function changedPercent(previous: Uint8ClampedArray, next: Uint8ClampedArray): number {
  if (previous.length === 0 || previous.length !== next.length) return 100;
  if (previous.length % 4 !== 0) return 100;

  let changed = 0;
  for (let index = 0; index < previous.length; index += 4) {
    const red = Math.abs((previous[index] ?? 0) - (next[index] ?? 0));
    const green = Math.abs((previous[index + 1] ?? 0) - (next[index + 1] ?? 0));
    const blue = Math.abs((previous[index + 2] ?? 0) - (next[index + 2] ?? 0));
    if (red > CHANNEL_TOLERANCE || green > CHANNEL_TOLERANCE || blue > CHANNEL_TOLERANCE) {
      changed += 1;
    }
  }
  return (changed / (previous.length / 4)) * 100;
}

/** True when a change is at or above the configured share of the screen. */
export function isChangeSignificant(percent: number, thresholdPercent: number): boolean {
  return percent >= thresholdPercent;
}

/**
 * The frame schedule (Appendix A): read when the screen has changed, and at
 * least once every still-screen interval even when it has not. A read that is
 * already running is not started again; the next tick catches up.
 */
export function isReadDue(input: {
  now: number;
  lastReadAt: number | null;
  stillFrameIntervalMs: number;
  changed: boolean;
}): boolean {
  if (input.lastReadAt === null || input.changed) return true;
  return input.now - input.lastReadAt >= input.stillFrameIntervalMs;
}
