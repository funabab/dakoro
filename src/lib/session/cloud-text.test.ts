import { describe, expect, it, vi } from "vitest";
import { CloudAiError } from "~/lib/cloud-ai";
import { createCloudKeyNames } from "./cloud-text";
import { createFixedBuddyReplies, FIXED_BUDDY_LINES } from "./fixed-buddy";
import { createKeyNamesAdapter } from "./key-names";
import { buildKeyNamesPrompt } from "./prompts";

describe("key names from the cloud", () => {
  it("sends the on-device prompt, built from the goal alone, and caches the answer", async () => {
    const generate = vi.fn(async () => '{"keyNames":["electricity bill","City Power"]}');
    const model = createCloudKeyNames(async () => ({ generate }));
    const adapter = createKeyNamesAdapter({ nano: model });

    await expect(adapter.prepareNow("Pay the electricity bill")).resolves.toEqual([
      "electricity bill",
      "City Power",
    ]);
    await adapter.prepareNow("Pay the electricity bill");

    expect(generate).toHaveBeenCalledOnce();
    expect(generate).toHaveBeenCalledWith({
      schema: "key-names",
      prompt: buildKeyNamesPrompt("Pay the electricity bill"),
    });
    await expect(model.availability()).resolves.toBe("available");
  });

  it("refuses an image and anything that is not key names before any provider sees it", async () => {
    const generate = vi.fn(async () => "x");
    const model = createCloudKeyNames(async () => ({ generate }));
    await expect(
      model.generate({
        schema: "key-names",
        prompt: "p",
        image: { mimeType: "image/jpeg", data: "abc" },
      }),
    ).rejects.toThrow(/image can never be sent/);
    await expect(model.generate({ schema: "buddy", prompt: "What's your plan?" })).rejects.toThrow(
      /does not answer "buddy"/,
    );
    await expect(model.generate({ schema: "frame", prompt: "p" })).rejects.toThrow();
    expect(generate).not.toHaveBeenCalled();
  });

  it("remembers that the last call hit the cloud's limit, and forgets on the next answer", async () => {
    let refuse = true;
    const model = createCloudKeyNames(async () => ({
      generate: async () => {
        if (refuse) throw new CloudAiError("Quota exceeded", { status: 429 });
        return '{"keyNames":["bill"]}';
      },
    }));
    const adapter = createKeyNamesAdapter({ nano: model });
    expect(model.limited()).toBe(false);
    await expect(adapter.prepareNow("Pay the bill")).resolves.toEqual([]);
    expect(model.limited()).toBe(true);
    refuse = false;
    await expect(adapter.prepareNow("Pay the bill")).resolves.toEqual(["bill"]);
    expect(model.limited()).toBe(false);
  });

  it("does not call an ordinary failure a limit", async () => {
    const model = createCloudKeyNames(async () => ({
      generate: async () => Promise.reject(new TypeError("Failed to fetch")),
    }));
    await createKeyNamesAdapter({ nano: model }).prepareNow("goal");
    expect(model.limited()).toBe(false);
  });

  it("leaves the names as they were when the cloud fails", async () => {
    const model = createCloudKeyNames(async () => ({
      generate: async () => Promise.reject(new Error("429")),
    }));
    await expect(createKeyNamesAdapter({ nano: model }).prepareNow("goal")).resolves.toEqual([]);
  });
});

describe("Buddy's fixed lines", () => {
  it("answers every kind from the written lines, with no model", async () => {
    const buddy = createFixedBuddyReplies();
    for (const kind of ["plan", "encouragement", "congratulation"] as const) {
      const input =
        kind === "plan"
          ? { kind, goal: "g", plan: "p" }
          : kind === "encouragement"
            ? { kind, goal: "g", whatGotInTheWay: "" }
            : { kind, goal: "g", plan: null, verdict: null, summary: null };
      expect(FIXED_BUDDY_LINES[kind]).toContain(await buddy.reply(input));
    }
  });

  it("never says the same line twice running, and asks nothing", () => {
    const buddy = createFixedBuddyReplies({ random: () => 0 });
    const said = [
      buddy.line("encouragement"),
      buddy.line("encouragement"),
      buddy.line("encouragement"),
    ];
    expect(said[0]).not.toBe(said[1]);
    expect(said[1]).not.toBe(said[2]);
    for (const lines of Object.values(FIXED_BUDDY_LINES)) {
      expect(lines.length).toBeGreaterThanOrEqual(3);
      for (const line of lines) expect(line).not.toContain("?");
    }
  });
});
