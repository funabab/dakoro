import { FALLBACK_REPLIES } from "~/features/session/machine/messages";
import type { BuddyReplyInput } from "~/features/session/machine/types";
import { abortReason } from "~/lib/device/abort";
import type { CaptionStore } from "./captions";
import { createReplyChunker } from "./chunker";
import type { NanoClient } from "./nano";
import { buildBuddyPrompt } from "./prompts";
import type { SessionVoice } from "./voice";

/**
 * Buddy's on-device conversation replies (PRD 9.4, 9.7, 9.9). The model writes
 * in character from a small prompt per kind and the answer streams in: the
 * chunker cuts it at sentences and long clauses, and each piece goes straight
 * to the voice queue, so the first sentence is speaking while the rest is
 * still being written (TECH-STACK 7.3).
 *
 * The reply keeps the old guarantees: two short sentences and a 300-character
 * cap, a fixed line when Nano fails before saying anything, and no session
 * waiting on a slow model. A reply already spoken in chunks is marked so the
 * machine's later `speak()` of the whole text does not repeat it.
 *
 * One reply runs at a time. `cancel()` on End, Skip or unmount stops the read
 * and the next reply starts cleanly; Chrome may finish its own call, but its
 * text is never used again.
 */
export interface BuddyReplies {
  /**
   * Streams one reply. `signal` is the machine's invoke signal: when it
   * aborts (callTimeout, End, Skip, any state exit) the generation, the
   * queued speech and the caption are abandoned together, so an abandoned
   * reply never talks over the fallback line.
   */
  reply(input: BuddyReplyInput, signal?: AbortSignal): Promise<string>;
  /** Stops the reply being read and spoken, for dispose. */
  cancel(): void;
}

/** The cap `shortenReply` has always applied (PRD 9.4). */
const MAX_CHARS = 300;
const MAX_SENTENCES = 2;

function endsSentence(text: string): boolean {
  return /[.!?…]+["'”’)\]]*$/.test(text.trimEnd());
}

/** Collapses the model's whitespace. Quotes are handled at the reply's ends. */
function cleanChunk(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export function createBuddyReplies(options: {
  nano: Pick<NanoClient, "stream">;
  voice?: Pick<SessionVoice, "speak" | "markSpoken"> &
    Partial<Pick<SessionVoice, "onLineStart" | "onLineEnd">>;
  /** Read on each reply, so a setting changed before it applies. */
  speaksAloud?: () => boolean;
  captions?: CaptionStore;
}): BuddyReplies {
  let current: AbortController | null = null;

  // The voice reports each line's start and end; captions follow the audio.
  options.voice?.onLineStart?.((line) => options.captions?.playing(line));
  options.voice?.onLineEnd?.((line) => options.captions?.settled(line));

  async function streamReply(input: BuddyReplyInput, controller: AbortController): Promise<string> {
    if (controller.signal.aborted) throw abortReason(controller.signal);
    const chunker = createReplyChunker();
    const speaksAloud = (options.speaksAloud?.() ?? true) && options.voice !== undefined;
    const spoken = options.voice;
    const captions = options.captions;
    captions?.begin(speaksAloud);
    const pieces: string[] = [];
    let characters = 0;
    let sentences = 0;
    let full = false;

    function giveUp(): string {
      captions?.clear();
      return FALLBACK_REPLIES[input.kind];
    }

    function take(chunk: string, last = false): boolean {
      let text = cleanChunk(chunk);
      if (text.length === 0) return false;
      if (characters >= MAX_CHARS || sentences >= MAX_SENTENCES) {
        full = true;
        return false;
      }
      // A model may wrap its whole answer in quotes. Only the reply's first
      // and last edges are trimmed: `She said "go."` keeps its quote.
      if (pieces.length === 0) text = text.replace(/^["'“”]+/, "");
      const room = MAX_CHARS - characters - (pieces.length > 0 ? 1 : 0);
      let piece = text;
      if (piece.length > room) {
        const cut = piece.slice(0, Math.max(0, room - 1));
        const space = cut.lastIndexOf(" ");
        piece = `${(space > 0 ? cut.slice(0, space) : cut).trimEnd()}…`;
        full = true;
      }
      if (piece.length === 0) return false;
      if (endsSentence(piece)) {
        sentences += 1;
        if (sentences >= MAX_SENTENCES) full = true;
      }
      if (last || full) piece = piece.replace(/["'“”]+$/, "");
      if (piece.length === 0) return false;
      pieces.push(piece);
      characters += piece.length + (pieces.length > 1 ? 1 : 0);
      captions?.generated(piece);
      // Chunks are a sequence: two identical sentences are said twice. Only
      // nudges and whole lines are deduped.
      if (speaksAloud) spoken?.speak(piece, { dedupe: false });
      return true;
    }

    let text = "";
    try {
      for await (const delta of options.nano.stream({
        schema: "buddy",
        prompt: buildBuddyPrompt(input),
        signal: controller.signal,
      })) {
        text += delta;
        for (const chunk of chunker.push(delta)) {
          take(chunk);
          if (full) break;
        }
        if (full) break;
      }
    } catch {
      if (controller.signal.aborted) throw abortReason(controller.signal);
      // Keep what was already said; only a reply with no words falls back,
      // so the voice is never switched to a different line mid-answer.
      if (text.trim().length === 0) return giveUp();
    }
    if (controller.signal.aborted) throw abortReason(controller.signal);
    if (!full) {
      for (const chunk of chunker.flush()) take(chunk, true);
    }

    const reply = pieces.join(" ").replace(/\s+/g, " ").trim();
    if (reply.length === 0) return giveUp();
    if (speaksAloud) spoken?.markSpoken(reply);
    captions?.finish();
    return reply;
  }

  return {
    async reply(input, signal) {
      current?.abort();
      const controller = new AbortController();
      current = controller;
      // The abandoned caption must go. The machine speaks its fallback in the
      // same step that stops the invoke, and xstate aborts this signal *after*
      // those entry actions, so the voice queue is cleared just before the
      // fallback is queued (the machine and the view do that) instead of here:
      // stopping the whole voice now would also drop the fallback.
      const abandon = () => {
        options.captions?.clear();
      };
      controller.signal.addEventListener("abort", abandon, { once: true });
      const forward = () => controller.abort(signal ? abortReason(signal) : undefined);
      if (signal?.aborted) forward();
      else signal?.addEventListener("abort", forward, { once: true });
      try {
        return await streamReply(input, controller);
      } finally {
        signal?.removeEventListener("abort", forward);
        controller.signal.removeEventListener("abort", abandon);
        if (current === controller) current = null;
      }
    },

    cancel() {
      current?.abort();
      current = null;
      // No active reply, but a finished one may still have queued audio.
      options.captions?.clear();
    },
  };
}
