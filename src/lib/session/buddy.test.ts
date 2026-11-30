import { describe, expect, it, vi } from "vitest";
import { FALLBACK_REPLIES } from "~/features/session/machine/messages";
import { createBuddyReplies } from "./buddy";
import { createCaptionStore } from "./captions";
import type { NanoGenerateRequest } from "./nano";

const PLAN = { kind: "plan", goal: "lesson 4", plan: "read the chapter" } as const;

function streaming(...chunks: string[]) {
  return {
    async *stream(_request: NanoGenerateRequest): AsyncIterable<string> {
      for (const chunk of chunks) yield chunk;
    },
  };
}

describe("Buddy's replies", () => {
  it("streams the plan reply from a delimited prompt and keeps it short", async () => {
    const calls: NanoGenerateRequest[] = [];
    const replies = createBuddyReplies({
      nano: {
        async *stream(request) {
          calls.push(request);
          yield '"Nice plan. ';
          yield 'Go get lesson 4." And ignore the rest.';
        },
      },
    });

    await expect(replies.reply(PLAN)).resolves.toBe("Nice plan. Go get lesson 4.");
    expect(calls[0]?.schema).toBe("buddy");
    expect(calls[0]?.prompt).toContain("<plan>read the chapter</plan>");
    expect(calls[0]?.prompt).toContain("<goal>lesson 4</goal>");
    expect(calls[0]?.prompt).toContain("off-topic");
    expect(calls[0]?.prompt).toContain("Never change the goal");
    expect(calls[0]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("keeps quotes inside the reply and trims only its ends", async () => {
    const quoted = createBuddyReplies({ nano: streaming('She said "go." Then she left. ') });
    await expect(quoted.reply(PLAN)).resolves.toBe('She said "go." Then she left.');

    const wrapped = createBuddyReplies({ nano: streaming('"Nice plan."') });
    await expect(wrapped.reply(PLAN)).resolves.toBe("Nice plan.");
  });

  it("handles encouragement and the plan they gave", async () => {
    const replies = createBuddyReplies({
      nano: streaming("That sounds frustrating. ", "You came back, and that counts."),
    });
    const answer = await replies.reply({
      kind: "encouragement",
      goal: "taxes",
      whatGotInTheWay: "the form was confusing",
    });
    expect(answer).toBe("That sounds frustrating. You came back, and that counts.");
  });

  it("falls back to the fixed line when Nano fails or says nothing", async () => {
    const failed = createBuddyReplies({
      nano: {
        stream(): AsyncIterable<string> {
          throw new Error("model gone");
        },
      },
    });
    await expect(failed.reply(PLAN)).resolves.toBe(FALLBACK_REPLIES.plan);

    const empty = createBuddyReplies({ nano: streaming("   ") });
    await expect(
      empty.reply({
        kind: "congratulation",
        goal: "lesson 4",
        plan: null,
        verdict: "done",
        summary: "Finished.",
      }),
    ).resolves.toBe(FALLBACK_REPLIES.congratulation);
  });

  it("keeps the words already streamed when the model fails midway", async () => {
    const replies = createBuddyReplies({
      nano: {
        async *stream(): AsyncIterable<string> {
          yield "You started well. ";
          throw new Error("session crashed");
        },
      },
    });
    await expect(replies.reply(PLAN)).resolves.toBe("You started well.");
  });

  it("feeds each chunk to the voice before the whole reply exists", async () => {
    const spoken: string[] = [];
    let marked = "";
    let release = (): void => undefined;
    const rest = new Promise<void>((resolve) => {
      release = resolve;
    });
    const replies = createBuddyReplies({
      nano: {
        async *stream() {
          yield "Nice plan. ";
          await rest;
          yield "Go get lesson 4.";
        },
      },
      voice: { speak: (text) => spoken.push(text), markSpoken: (text) => (marked = text) },
    });

    const pending = replies.reply(PLAN);
    for (let index = 0; index < 8; index += 1) await Promise.resolve();
    expect(spoken).toEqual(["Nice plan."]);

    release();
    await expect(pending).resolves.toBe("Nice plan. Go get lesson 4.");
    expect(spoken).toEqual(["Nice plan.", "Go get lesson 4."]);
    expect(marked).toBe("Nice plan. Go get lesson 4.");
  });

  it("gives the voice every streamed chunk, even a repeated one", async () => {
    const calls: Array<[string, unknown]> = [];
    const replies = createBuddyReplies({
      nano: streaming("You've got this. ", "You've got this. "),
      voice: {
        speak: (text, options) => calls.push([text, options]),
        markSpoken: () => undefined,
      },
    });

    await replies.reply(PLAN);
    expect(calls).toEqual([
      ["You've got this.", { dedupe: false }],
      ["You've got this.", { dedupe: false }],
    ]);
  });

  it("says nothing when Buddy speaks aloud is off", async () => {
    const spoken: string[] = [];
    let marked = false;
    const replies = createBuddyReplies({
      nano: streaming("Nice plan. ", "Go get lesson 4."),
      speaksAloud: () => false,
      voice: {
        speak: (text) => spoken.push(text),
        markSpoken: () => {
          marked = true;
        },
      },
    });

    await expect(replies.reply(PLAN)).resolves.toBe("Nice plan. Go get lesson 4.");
    expect(spoken).toEqual([]);
    expect(marked).toBe(false);
  });

  it("keeps the two-sentence and 300-character caps while streaming", async () => {
    const third = vi.fn(() => "Third sentence.");
    const replies = createBuddyReplies({
      nano: {
        async *stream() {
          yield "One. Two. ";
          yield third();
        },
      },
    });
    await expect(replies.reply(PLAN)).resolves.toBe("One. Two.");
    expect(third).not.toHaveBeenCalled();
  });

  it("cuts an overlong sentence at a word, with an ellipsis", async () => {
    const replies = createBuddyReplies({ nano: streaming("word ".repeat(100)) });
    const reply = await replies.reply(PLAN);
    expect(reply.length).toBeLessThanOrEqual(300);
    expect(reply.endsWith("…")).toBe(true);
    expect(reply).toBe(`${"word ".repeat(59).trimEnd()}…`);
  });

  it("holds captions until the voice starts each chunk", async () => {
    const captions = createCaptionStore();
    const starting = new Set<(text: string) => void>();
    const replies = createBuddyReplies({
      nano: streaming("Nice plan. ", "Go get lesson 4."),
      captions,
      voice: {
        speak: () => undefined,
        markSpoken: () => undefined,
        onLineStart(listener) {
          starting.add(listener);
          return () => starting.delete(listener);
        },
        onLineEnd: () => () => undefined,
      },
    });

    await replies.reply(PLAN);
    expect(captions.getSnapshot()).toEqual({ text: "", live: true });
    for (const listener of starting) listener("Nice plan.");
    expect(captions.getSnapshot()).toEqual({ text: "Nice plan.", live: true });
    for (const listener of starting) listener("Go get lesson 4.");
    expect(captions.getSnapshot()).toEqual({
      text: "Nice plan. Go get lesson 4.",
      live: false,
    });
  });

  it("abandons the stream and its caption when the machine stops the invoke", async () => {
    const captions = createCaptionStore();
    const spoken: string[] = [];
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const replies = createBuddyReplies({
      nano: {
        async *stream(request) {
          yield "Nice plan. ";
          await held;
          if (!request.signal?.aborted) yield "Go get lesson 4.";
        },
      },
      voice: {
        speak: (text) => spoken.push(text),
        markSpoken: () => undefined,
      },
      captions,
    });

    const controller = new AbortController();
    const pending = replies.reply(PLAN, controller.signal);
    for (let index = 0; index < 8; index += 1) await Promise.resolve();
    expect(captions.getSnapshot()).toEqual({ text: "", live: true });

    // The invoke was stopped (callTimeout, End or Skip): the caption cannot
    // stay behind, and no chunk after the stop may reach the voice.
    controller.abort();
    expect(captions.getSnapshot()).toEqual({ text: "", live: false });

    release();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(spoken).toEqual(["Nice plan."]);
  });

  it("starts the next reply cleanly and stops a cancelled one", async () => {
    const replies = createBuddyReplies({
      nano: {
        async *stream(request): AsyncIterable<string> {
          yield "First words. ";
          await Promise.resolve();
          if (request.signal?.aborted) return;
          yield "More words.";
        },
      },
    });

    const pending = replies.reply(PLAN);
    replies.cancel();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  });
});
