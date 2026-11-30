/**
 * Changes how fast speech plays without changing its pitch (PRD 9.15,
 * "Voice speed").
 *
 * Phonon has no speed setting, and playing a buffer faster or slower through
 * Web Audio's `playbackRate` moves the pitch with it: "Faster" (1.14) made
 * Buddy's voice two semitones higher and "Slower" two lower. This stretches
 * the samples themselves instead, so the buffer is then played at its
 * recorded rate.
 *
 * The method is WSOLA (waveform-similarity overlap-add): short windowed
 * frames are taken from the input at the new spacing and overlap-added at
 * the old one. Each frame's start is nudged, within a few milliseconds, to
 * where it lines up best with what would naturally have followed the frame
 * before it, which keeps the voice's pitch periods whole instead of
 * producing the warble of a plain overlap-add. It is plain arithmetic on the
 * samples: a five-second line costs a few tens of milliseconds.
 *
 * `rate` above 1 is faster (shorter), below 1 slower (longer). A rate of 1,
 * a rate that is not a positive number, or a clip too short to frame comes
 * back unchanged.
 */
export function keepPitch(samples: Float32Array, sampleRate: number, rate: number): Float32Array {
  if (!Number.isFinite(rate) || rate <= 0 || Math.abs(rate - 1) < 0.001) return samples;
  // 30 ms frames hold two or more pitch periods of any speaking voice.
  const frame = Math.max(64, Math.round(sampleRate * 0.03) & ~1);
  const hopOut = frame / 2;
  const hopIn = hopOut * rate;
  const reach = Math.max(8, Math.round(sampleRate * 0.008));
  const total = samples.length;
  if (total < frame * 3) return samples;

  const length = Math.max(1, Math.round(total / rate));
  const out = new Float32Array(length + frame);
  const weight = new Float32Array(length + frame);
  const window = new Float32Array(frame);
  for (let index = 0; index < frame; index += 1) {
    window[index] = 0.5 - 0.5 * Math.cos((2 * Math.PI * (index + 0.5)) / frame);
  }

  let previous = 0;
  for (let step = 0; step * hopOut < length; step += 1) {
    const target = Math.round(step * hopIn);
    let start = target;
    if (step > 0) {
      // What would have come next had nothing been skipped or repeated.
      const natural = previous + hopOut;
      let best = Number.NEGATIVE_INFINITY;
      for (let shift = -reach; shift <= reach; shift += 1) {
        const candidate = target + shift;
        if (candidate < 0 || candidate + hopOut > total || natural + hopOut > total) continue;
        let match = 0;
        for (let index = 0; index < hopOut; index += 2) {
          match += (samples[candidate + index] ?? 0) * (samples[natural + index] ?? 0);
        }
        if (match > best) {
          best = match;
          start = candidate;
        }
      }
    }
    if (start >= total) break;
    const at = step * hopOut;
    for (let index = 0; index < frame; index += 1) {
      const value = samples[start + index];
      if (value === undefined) break;
      const gain = window[index] ?? 0;
      out[at + index] = (out[at + index] ?? 0) + value * gain;
      weight[at + index] = (weight[at + index] ?? 0) + gain;
    }
    previous = start;
  }

  const result = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    const sum = weight[index] ?? 0;
    result[index] = sum > 1e-3 ? (out[index] ?? 0) / sum : 0;
  }
  return result;
}
