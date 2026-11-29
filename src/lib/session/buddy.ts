import { FALLBACK_REPLIES } from "~/app/session/machine/messages";
import type { BuddyReplyInput } from "~/app/session/machine/types";
import { abortReason } from "~/lib/device/abort";
import type { NanoClient } from "./nano";
import { buildBuddyPrompt, shortenReply } from "./prompts";

/**
 * Buddy's on-device conversation replies (PRD 9.4, 9.7, 9.9). The model writes
 * in character from a small prompt per kind, and the answer streams in so the
 * voice and captions can start before it is finished (TECH-STACK 7.3). The
 * adapter keeps the answer short and falls back to the fixed line when Nano
 * fails before saying anything, so a slow reply never blocks a session.
 *
 * One reply runs at a time. Starting another, or `cancel()` on End, stops the
 * read; the on-device call itself may finish in Chrome, but its text is never
 * used again.
 */
export interface BuddyReplies {
  reply(input: BuddyReplyInput): Promise<string>;
  /** Stops the reply being read, for End, Skip or unmount. */
  cancel(): void;
}

export function createBuddyReplies(options: { nano: Pick<NanoClient, "stream"> }): BuddyReplies {
  let current: AbortController | null = null;

  return {
    async reply(input) {
      current?.abort();
      const controller = new AbortController();
      current = controller;
      let text = "";
      try {
        for await (const delta of options.nano.stream({
          schema: "buddy",
          prompt: buildBuddyPrompt(input),
          signal: controller.signal,
        })) {
          text += delta;
        }
      } catch {
        if (controller.signal.aborted) throw abortReason(controller.signal);
        // Keep what was already said; only a reply with no words falls back,
        // so the voice is never switched to a different line mid-answer.
        if (text.trim().length === 0) return FALLBACK_REPLIES[input.kind];
      } finally {
        if (current === controller) current = null;
      }
      if (controller.signal.aborted) throw abortReason(controller.signal);
      return shortenReply(text) || FALLBACK_REPLIES[input.kind];
    },

    cancel() {
      current?.abort();
      current = null;
    },
  };
}
