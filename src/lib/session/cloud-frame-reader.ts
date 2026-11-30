import type { CloudAi } from "~/lib/cloud-ai";
import { CloudAiError, isQuotaError } from "~/lib/cloud-ai";
import type { OcrEngine } from "~/lib/ocr/engine";
import type { FrameReader, FrameReading } from "./frame-reader";
import { loadNameFinder, type NameFinder } from "./name-finder";
import {
  buildOcrFramePrompt,
  buildPayload,
  parseOcrFrameReply,
  payloadText,
  textSimilarity,
} from "./ocr-payload";

/**
 * The frame reader for a device without Gemini Nano (PRD 8.2, 9.6;
 * TECH-STACK 7.4). Same `FrameReader` as the on-device one, so the watcher
 * and the machine cannot tell them apart:
 *
 * 1. the frame's text is read on the device (OCR, in a worker);
 * 2. private details are redacted on the device;
 * 3. only the redacted text, with the goal and key names, goes to the cloud
 *    model for the verdict.
 *
 * The frame itself is never encoded, stored or sent: this reader takes an
 * `ImageBitmap`, hands it to the on-device text reader and has nothing else
 * to give the cloud but a string.
 *
 * Cloud calls are the scarce thing (the project's quota is small), so the
 * reader spends them carefully:
 * - at least `minIntervalMs` between two calls, and one at a time (the
 *   watcher already reads one frame at a time);
 * - a screen whose text is the same as, or nearly the same as, the one last
 *   judged reuses that verdict for `sameScreenMs` (typing a sentence or
 *   scrolling a little is not a new screen);
 * - a screen with no readable text is `unsure` without a call;
 * - at most `maxCallsPerSession` calls; after that every frame is `unsure`;
 * - a call refused for the rate limit or quota (429) is thrown, not hidden:
 *   the watcher ends the session as Interrupted and the person is told why
 *   (PRD 9.6). Watching on with no verdicts would look like Buddy working;
 * - any other failed call (offline, a timeout, a 5xx) is `unsure`, and
 *   nothing is sent again until `backoffMs` has passed, doubling on each
 *   further failure. It never retries in a loop.
 *
 * `unsure` is the safe answer everywhere: it never nudges and never resets
 * an off-task streak (PRD 9.6).
 */

export interface CloudFrameReaderOptions {
  ocr: Pick<OcrEngine, "read">;
  cloud: () => Promise<Pick<CloudAi, "generate">>;
  /** Least time between two cloud calls. Default 6 s. */
  minIntervalMs?: number;
  /** How long a verdict stands for a screen that still reads the same. Default 30 s. */
  sameScreenMs?: number;
  /** The first wait after a failed call. Default 30 s. */
  backoffMs?: number;
  /** The longest wait after repeated failures. Default 5 min. */
  maxBackoffMs?: number;
  /** Cloud calls one session may make. Default 120. */
  maxCallsPerSession?: number;
  /** Texts at least this alike are the same screen. Default 0.8. */
  sameScreenSimilarity?: number;
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
  /**
   * Loads the on-device name tagger. Defaults to the app's own
   * (`name-finder.ts`); if it can't load, frames are still read and the
   * redactor's own patterns still run.
   */
  names?: () => Promise<NameFinder>;
}

export interface CloudFrameReader extends FrameReader {
  /** Cloud calls made so far, answered or not. */
  calls(): number;
}

export const CLOUD_READ_DEFAULTS = {
  minIntervalMs: 6_000,
  sameScreenMs: 30_000,
  backoffMs: 30_000,
  maxBackoffMs: 300_000,
  maxCallsPerSession: 120,
  sameScreenSimilarity: 0.8,
} as const;

const UNSURE: FrameReading = { verdict: "unsure" };

export function createCloudFrameReader(options: CloudFrameReaderOptions): CloudFrameReader {
  const settings = {
    minIntervalMs: options.minIntervalMs ?? CLOUD_READ_DEFAULTS.minIntervalMs,
    sameScreenMs: options.sameScreenMs ?? CLOUD_READ_DEFAULTS.sameScreenMs,
    backoffMs: options.backoffMs ?? CLOUD_READ_DEFAULTS.backoffMs,
    maxBackoffMs: options.maxBackoffMs ?? CLOUD_READ_DEFAULTS.maxBackoffMs,
    maxCalls: options.maxCallsPerSession ?? CLOUD_READ_DEFAULTS.maxCallsPerSession,
    similarity: options.sameScreenSimilarity ?? CLOUD_READ_DEFAULTS.sameScreenSimilarity,
  };
  const now = options.now ?? (() => performance.now());
  const wait =
    options.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  let calls = 0;
  let failures = 0;
  let lastCallAt: number | null = null;
  let quietUntil = 0;
  /** The last screen the cloud judged, and for whom. */
  let judged: {
    text: string;
    goal: string;
    keyNames: string;
    reading: FrameReading;
    at: number;
  } | null = null;

  function sameScreen(text: string, goal: string, keyNames: string): FrameReading | null {
    if (!judged || judged.goal !== goal || judged.keyNames !== keyNames) return null;
    if (text === judged.text) {
      // Identical text is the same evidence; the still-screen refresh below
      // still asks again once the verdict is old.
      return now() - judged.at < settings.sameScreenMs ? judged.reading : null;
    }
    if (now() - judged.at >= settings.sameScreenMs) return null;
    return textSimilarity(text, judged.text) >= settings.similarity ? judged.reading : null;
  }

  return {
    calls: () => calls,

    async read(input) {
      const frame = input.bitmap;
      if (!frame) return UNSURE;

      // After a failure, or with the session's calls spent, there is nothing
      // to ask: don't spend the device's time reading the frame either.
      if (calls >= settings.maxCalls || now() < quietUntil) {
        frame.close();
        return UNSURE;
      }

      // An OCR failure is the reader itself being lost: it is thrown, and the
      // watcher turns it into the reload path.
      const read = await options.ocr.read(frame);
      const findNames = await (options.names ?? loadNameFinder)().catch(() => undefined);
      const payload = buildPayload(
        read.items,
        read.width,
        read.height,
        [input.goal, ...input.keyNames],
        findNames,
      );
      if (payload.lines.length === 0) return UNSURE;

      const text = payloadText(payload);
      const keyNames = input.keyNames.join("\n");
      const reused = sameScreen(text, input.goal, keyNames);
      if (reused) return reused;

      if (lastCallAt !== null) {
        const remaining = settings.minIntervalMs - (now() - lastCallAt);
        if (remaining > 0) await wait(remaining);
      }
      if (calls >= settings.maxCalls || now() < quietUntil) return UNSURE;

      calls += 1;
      lastCallAt = now();
      try {
        const cloud = await options.cloud();
        const reply = await cloud.generate({
          schema: "frame",
          prompt: buildOcrFramePrompt(input.goal, input.keyNames, payload),
        });
        failures = 0;
        const reading = parseOcrFrameReply(reply);
        if (!reading) return UNSURE;
        judged = { text, goal: input.goal, keyNames, reading, at: now() };
        return reading;
      } catch (error) {
        // The limit is not something to wait out quietly: the session stops.
        if (isQuotaError(error)) throw error;
        failures += 1;
        const asked = error instanceof CloudAiError ? (error.retryAfterMs ?? 0) : 0;
        const doubled = settings.backoffMs * 2 ** (failures - 1);
        quietUntil = now() + Math.max(asked, Math.min(doubled, settings.maxBackoffMs));
        return UNSURE;
      }
    },
  };
}
