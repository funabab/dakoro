import { describe, expect, it } from "vitest";
import { keepPitch } from "./time-stretch";

const RATE = 24_000;

/** A voiced-like tone: a fundamental with two harmonics. */
function tone(hertz: number, seconds: number): Float32Array {
  const samples = new Float32Array(Math.round(RATE * seconds));
  for (let index = 0; index < samples.length; index += 1) {
    const t = index / RATE;
    samples[index] =
      0.5 * Math.sin(2 * Math.PI * hertz * t) +
      0.25 * Math.sin(2 * Math.PI * 2 * hertz * t) +
      0.1 * Math.sin(2 * Math.PI * 3 * hertz * t);
  }
  return samples;
}

/** The fundamental, from the spacing that best matches the signal to itself. */
function pitchOf(samples: Float32Array): number {
  const from = Math.floor(samples.length * 0.25);
  const size = Math.floor(samples.length * 0.5);
  let best = 0;
  let bestLag = 1;
  for (let lag = Math.floor(RATE / 500); lag <= Math.ceil(RATE / 60); lag += 1) {
    let sum = 0;
    for (let index = from; index < from + size - lag; index += 1) {
      sum += (samples[index] ?? 0) * (samples[index + lag] ?? 0);
    }
    const score = sum / (size - lag);
    if (score > best * 1.02) {
      best = score;
      bestLag = lag;
    }
  }
  return RATE / bestLag;
}

function loudness(samples: Float32Array): number {
  const from = Math.floor(samples.length * 0.25);
  const to = Math.floor(samples.length * 0.75);
  let sum = 0;
  for (let index = from; index < to; index += 1) sum += (samples[index] ?? 0) ** 2;
  return Math.sqrt(sum / (to - from));
}

describe("voice speed without a change of pitch (PRD 9.15)", () => {
  // Settings' Slower and Faster, and the pitches of a low and a high voice.
  for (const rate of [0.88, 1.14]) {
    for (const hertz of [110, 220]) {
      it(`plays a ${hertz} Hz voice at ${rate}× and leaves it at ${hertz} Hz`, () => {
        const input = tone(hertz, 1.5);
        const output = keepPitch(input, RATE, rate);

        // The length is what the speed says it should be...
        expect(output.length).toBe(Math.round(input.length / rate));
        // ...the pitch is where it was (playbackRate would have moved it to
        // 0.88× or 1.14× of this, far outside two percent)...
        expect(Math.abs(pitchOf(output) - hertz) / hertz).toBeLessThan(0.02);
        expect(Math.abs(pitchOf(input) - hertz) / hertz).toBeLessThan(0.02);
        // ...and it is as loud, with nothing broken in it.
        expect(loudness(output) / loudness(input)).toBeGreaterThan(0.85);
        expect(loudness(output) / loudness(input)).toBeLessThan(1.15);
        expect(output.every((value) => Number.isFinite(value) && Math.abs(value) <= 1)).toBe(true);
      });
    }
  }

  it("returns the same samples at normal speed, for a bad rate and for a clip too short to frame", () => {
    const input = tone(220, 0.5);
    expect(keepPitch(input, RATE, 1)).toBe(input);
    expect(keepPitch(input, RATE, 0)).toBe(input);
    expect(keepPitch(input, RATE, Number.NaN)).toBe(input);
    const short = tone(220, 0.02);
    expect(keepPitch(short, RATE, 1.14)).toBe(short);
  });

  it("keeps silence silent and handles real speech-like noise without clipping", () => {
    const silence = new Float32Array(RATE);
    expect(keepPitch(silence, RATE, 1.14).every((value) => value === 0)).toBe(true);

    let seed = 7;
    const noise = new Float32Array(RATE).map(() => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return (seed / 2_147_483_648 - 0.5) * 0.8;
    });
    const stretched = keepPitch(noise, RATE, 0.88);
    expect(stretched.length).toBe(Math.round(noise.length / 0.88));
    expect(stretched.every((value) => Number.isFinite(value) && Math.abs(value) <= 1)).toBe(true);
  });
});
