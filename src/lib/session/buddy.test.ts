import { describe, expect, it } from "vitest";
import { FALLBACK_REPLIES } from "~/app/session/machine/messages";
import { createBuddyReplies } from "./buddy";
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
