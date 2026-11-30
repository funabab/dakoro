import { describe, expect, it, vi } from "vitest";
import { CloudAiError } from "~/lib/cloud-ai";
import { OcrUnavailableError } from "~/lib/ocr/engine";
import { createCloudFrameReader } from "./cloud-frame-reader";
import { modelLostReason } from "./nano";
import type { OcrItem } from "./ocr-payload";

const IMAGE = { mimeType: "image/jpeg" as const, data: "" };

/** Screens with no words in common, so each is a new screen to judge. */
const PAGES = [
  "Trending videos music gaming",
  "Inbox compose starred snoozed",
  "Weather forecast rain tomorrow",
  "Shopping basket checkout delivery",
  "Football scores league table",
  "Recipe chickpeas paprika simmer",
  "Holiday flights hotels deals",
  "Podcast episodes sourdough baking",
  "Forum thread replies upvotes",
  "Lyrics chorus verse bridge",
  "Crossword clues across down",
  "Museum tickets exhibition opening",
];

function items(text: string): OcrItem[] {
  return text.split("\n").map((line, index) => ({
    text: line,
    score: 0.95,
    poly: [
      [10, 20 + index * 30],
      [600, 20 + index * 30],
      [600, 40 + index * 30],
      [10, 40 + index * 30],
    ],
  }));
}

function bitmap(): ImageBitmap {
  return { width: 1536, height: 960, close: vi.fn() } as unknown as ImageBitmap;
}

function setup(options: { reply?: () => Promise<string>; screens?: string[] } = {}) {
  let time = 0;
  const waits: number[] = [];
  const screens = [...(options.screens ?? ["Electricity bill payment page\nAmount due today"])];
  const ocr = {
    read: vi.fn(async (frame: ImageBitmap) => {
      const text = screens.length > 1 ? (screens.shift() ?? "") : (screens[0] ?? "");
      return {
        items: text ? items(text) : [],
        width: frame.width,
        height: frame.height,
        provider: "wasm",
      };
    }),
  };
  const generate = vi.fn<(request: { schema: string; prompt: string }) => Promise<string>>(
    options.reply ?? (async () => '{"verdict":"on-task","note":"Paying the bill."}'),
  );
  const reader = createCloudFrameReader({
    ocr,
    cloud: async () => ({ generate }),
    now: () => time,
    wait: async (ms) => {
      waits.push(ms);
      time += ms;
    },
  });
  const read = (frame: ImageBitmap | undefined = bitmap()) =>
    reader.read({
      goal: "Pay the electricity bill",
      keyNames: ["electricity bill"],
      image: IMAGE,
      bitmap: frame,
    });
  return {
    reader,
    read,
    ocr,
    generate,
    waits,
    advance(ms: number) {
      time += ms;
    },
  };
}

describe("the cloud frame reader", () => {
  it("reads the frame on the device and sends only redacted text", async () => {
    const test = setup({
      screens: ["Bill for daniel.reyes@northwind.co\nCard 4242 4242 4242 4242"],
    });
    await expect(test.read()).resolves.toEqual({ verdict: "on-task", note: "Paying the bill." });

    expect(test.generate).toHaveBeenCalledOnce();
    const request = test.generate.mock.calls[0]?.[0] as unknown as Record<string, unknown>;
    expect(Object.keys(request).sort()).toEqual(["prompt", "schema"]);
    expect(request.schema).toBe("frame");
    expect(typeof request.prompt).toBe("string");
    expect(request.prompt).toContain("[REDACTED:email]");
    expect(request.prompt).toContain("[REDACTED:card]");
    expect(request.prompt).not.toContain("daniel.reyes");
    expect(request.prompt).not.toContain("4242");
    expect(request.prompt).toContain("<goal>Pay the electricity bill</goal>");
  });

  it("is unsure without a bitmap, and never reads or calls for it", async () => {
    const test = setup();
    await expect(
      test.reader.read({ goal: "g", keyNames: [], image: { mimeType: "image/jpeg", data: "abc" } }),
    ).resolves.toEqual({ verdict: "unsure" });
    expect(test.ocr.read).not.toHaveBeenCalled();
    expect(test.generate).not.toHaveBeenCalled();
  });

  it("is unsure, without a call, for a screen with no readable text", async () => {
    const test = setup({ screens: [""] });
    await expect(test.read()).resolves.toEqual({ verdict: "unsure" });
    expect(test.generate).not.toHaveBeenCalled();
  });

  it("reuses the verdict while the screen reads the same", async () => {
    const test = setup();
    await test.read();
    test.advance(10_000);
    await expect(test.read()).resolves.toEqual({ verdict: "on-task", note: "Paying the bill." });
    expect(test.generate).toHaveBeenCalledOnce();
    expect(test.reader.calls()).toBe(1);
  });

  it("treats a little typing as the same screen", async () => {
    const base =
      "Cover letter for Lumen Health data analyst role\nDear hiring team I am writing to";
    const test = setup({ screens: [base, `${base} apply`, `${base} apply for`] });
    await test.read();
    test.advance(7_000);
    await test.read();
    test.advance(7_000);
    await test.read();
    expect(test.generate).toHaveBeenCalledOnce();
  });

  it("asks again once the verdict is as old as the still-screen interval", async () => {
    const test = setup();
    await test.read();
    test.advance(30_000);
    await test.read();
    expect(test.generate).toHaveBeenCalledTimes(2);
  });

  it("keeps two calls at least six seconds apart by waiting for the slot", async () => {
    const test = setup({ screens: ["Electricity bill payment", "Trending videos music gaming"] });
    await test.read();
    test.advance(2_000);
    await test.read();
    expect(test.waits).toEqual([4_000]);
    expect(test.generate).toHaveBeenCalledTimes(2);
  });

  it("asks again for the same screen when the goal changes", async () => {
    const test = setup();
    await test.read();
    test.advance(7_000);
    await test.reader.read({ goal: "Another goal", keyNames: [], image: IMAGE, bitmap: bitmap() });
    expect(test.generate).toHaveBeenCalledTimes(2);
  });

  it("is unsure on a 429 and stays quiet for the server's delay, never looping", async () => {
    const screens = [...PAGES];
    const test = setup({
      screens,
      reply: async () => {
        throw new CloudAiError("Quota exceeded", { status: 429, retryAfterMs: 45_000 });
      },
    });
    await expect(test.read()).resolves.toEqual({ verdict: "unsure" });
    for (let index = 0; index < 5; index += 1) {
      test.advance(8_000);
      const frame = bitmap();
      await expect(test.read(frame)).resolves.toEqual({ verdict: "unsure" });
      // Quiet frames are not even read: the bitmap is freed at once.
      expect(frame.close).toHaveBeenCalled();
    }
    expect(test.generate).toHaveBeenCalledOnce();
    expect(test.ocr.read).toHaveBeenCalledOnce();

    test.advance(10_000);
    await test.read();
    expect(test.generate).toHaveBeenCalledTimes(2);
  });

  it("backs off for the still-screen interval after any error, then twice as long", async () => {
    const screens = [...PAGES];
    const test = setup({ screens, reply: async () => Promise.reject(new Error("network")) });
    await test.read();
    test.advance(29_000);
    await test.read();
    expect(test.generate).toHaveBeenCalledOnce();
    test.advance(1_000);
    await test.read();
    expect(test.generate).toHaveBeenCalledTimes(2);
    test.advance(59_000);
    await test.read();
    expect(test.generate).toHaveBeenCalledTimes(2);
    test.advance(1_000);
    await test.read();
    expect(test.generate).toHaveBeenCalledTimes(3);
  });

  it("is unsure for a reply that does not fit, without backing off", async () => {
    const screens = ["First page of things", "Second page entirely different"];
    const test = setup({ screens, reply: async () => "I think they are working" });
    await expect(test.read()).resolves.toEqual({ verdict: "unsure" });
    test.advance(6_000);
    await test.read();
    expect(test.generate).toHaveBeenCalledTimes(2);
  });

  it("stops calling at the session's cap", async () => {
    const screens = [...PAGES];
    let time = 0;
    const generate = vi.fn(async () => '{"verdict":"off-task"}');
    const reader = createCloudFrameReader({
      ocr: {
        read: async (frame) => ({
          items: items(screens.shift() ?? "end"),
          width: frame.width,
          height: frame.height,
          provider: "wasm",
        }),
      },
      cloud: async () => ({ generate }),
      maxCallsPerSession: 3,
      now: () => time,
      wait: async (ms) => {
        time += ms;
      },
    });
    const verdicts: string[] = [];
    for (let index = 0; index < 6; index += 1) {
      time += 7_000;
      verdicts.push(
        (await reader.read({ goal: "g", keyNames: [], image: IMAGE, bitmap: bitmap() })).verdict,
      );
    }
    expect(verdicts).toEqual(["off-task", "off-task", "off-task", "unsure", "unsure", "unsure"]);
    expect(generate).toHaveBeenCalledTimes(3);
    expect(reader.calls()).toBe(3);
  });

  it("lets a lost text reader reach the session's reload path", async () => {
    const reader = createCloudFrameReader({
      ocr: { read: async () => Promise.reject(new OcrUnavailableError("Its worker stopped.")) },
      cloud: async () => ({ generate: vi.fn() }),
    });
    const failure = await reader
      .read({ goal: "g", keyNames: [], image: IMAGE, bitmap: bitmap() })
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(OcrUnavailableError);
    expect(modelLostReason(failure)).toContain("text reader");
  });
});
