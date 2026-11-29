import { FALLBACK_REPLIES } from "~/app/session/machine/messages";
import type { BuddyReplyInput } from "~/app/session/machine/types";
import type { NanoClient } from "./nano";
import { buildBuddyPrompt, shortenReply } from "./prompts";

/**
 * Buddy's on-device conversation replies (PRD 9.4, 9.7). The model writes in
 * character from a small prompt per kind; the adapter keeps the answer short
 * and falls back to the fixed line when Nano fails, so a slow reply never
 * blocks a session.
 */
export function createBuddyReplies(options: { nano: Pick<NanoClient, "generate"> }): {
  reply(input: BuddyReplyInput): Promise<string>;
} {
  return {
    async reply(input) {
      try {
        const text = await options.nano.generate({
          schema: "buddy",
          prompt: buildBuddyPrompt(input),
        });
        return shortenReply(text) || FALLBACK_REPLIES[input.kind];
      } catch {
        return FALLBACK_REPLIES[input.kind];
      }
    },
  };
}
