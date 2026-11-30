import { frameReadingSchema } from "~/features/session/machine/schemas";
import type { FrameVerdict } from "~/features/session/machine/types";
import type { NanoClient, NanoImage } from "./nano";
import { buildFramePrompt, parseModelJson } from "./prompts";

export interface FrameReading {
  readonly verdict: FrameVerdict;
  readonly note?: string;
}

export interface FrameReaderInput {
  readonly goal: string;
  readonly keyNames: readonly string[];
  /** The JPEG Gemini Nano reads. Only ever handed to the on-device model. */
  readonly image: NanoImage;
  /**
   * The same frame as a bitmap, on a device without Gemini Nano: its text is
   * read on the device and the bitmap goes no further (cloud-frame-reader.ts).
   */
  readonly bitmap?: ImageBitmap;
}

export interface FrameReader {
  read(input: FrameReaderInput): Promise<FrameReading>;
}

/**
 * Reads one frame with Nano (PRD 9.6). A reply that does not match the schema
 * is `unsure`: it never nudges and never resets an off-task streak. Model and
 * availability failures are not swallowed here; the watcher turns those into
 * MODEL_LOST so the reload path can run.
 */
export function createFrameReader(nano: Pick<NanoClient, "generate">): FrameReader {
  return {
    async read(input) {
      const text = await nano.generate({
        schema: "frame",
        prompt: buildFramePrompt(input.goal, input.keyNames),
        image: input.image,
      });
      const parsed = frameReadingSchema.safeParse(parseModelJson(text));
      if (!parsed.success) return { verdict: "unsure" };
      return parsed.data;
    },
  };
}
