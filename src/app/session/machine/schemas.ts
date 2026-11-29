import { z } from "zod";
import type { JudgeResult } from "./types";

/**
 * Zod guards at the two model boundaries. A judge answer that does not fit is
 * a failed call: the machine treats it as unclear and asks the user (PRD 9.7).
 * Nano's frame reading is validated by the screen watcher before it sends
 * `FRAME_READ`, so the machine only ever receives one of the three verdicts.
 */
export const judgeResultSchema = z.object({
  verdict: z.enum(["done", "unclear", "not-done"]),
  // PRD 9.7 asks for 1 to 3 sentences. Sentence counting is brittle; the
  // length cap is the reliable guard, and the prompt asks for the rest.
  summary: z.string().trim().min(1).max(1000),
}) satisfies z.ZodType<JudgeResult>;

export const frameReadingSchema = z.object({
  verdict: z.enum(["on-task", "off-task", "unsure"]),
  note: z.string().trim().max(500).optional(),
});

export type FrameReading = z.infer<typeof frameReadingSchema>;
