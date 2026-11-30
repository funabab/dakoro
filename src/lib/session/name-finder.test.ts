// @vitest-environment node
import { describe, expect, it } from "vitest";
import { cleanName, createNameFinder, loadNameFinder } from "./name-finder";
import { buildPayload, type OcrItem } from "./ocr-payload";
import { redactText } from "./redact";

const item = (text: string, row: number): OcrItem => ({
  text,
  score: 0.95,
  poly: [
    [10, 20 + row * 30],
    [600, 40 + row * 30],
  ],
});

describe("the on-device name finder", () => {
  it("finds names in running text, where the patterns alone find none", async () => {
    const findNames = await loadNameFinder();
    const line = "Jordan Morales <jo@x.io> replied to Sarah Miller";
    expect(redactText(line).text).toBe("Jordan Morales <[REDACTED:email]> replied to Sarah Miller");
    const out = redactText(line, { findNames }).text;
    expect(out).not.toContain("Jordan");
    expect(out).not.toContain("Miller");
    expect(out).toContain("[REDACTED:name]");
    expect(out).toContain("[REDACTED:email]");
  });

  it.each([
    ["Lunch with Sarah Miller on Friday", ["Sarah", "Miller"]],
    ["Fenna usually replies within an hour.", ["Fenna"]],
    ["Hi Fenna, is the oak bookshelf still available?", ["Fenna"]],
    ["Signed offer letter - Jordan Morales.pdf", ["Jordan"]],
    ["Jordan M. · Sign out", ["Jordan"]],
  ])("redacts the name in %j", async (line, gone) => {
    const out = redactText(line, { findNames: await loadNameFinder() }).text;
    for (const part of gone) expect(out).not.toContain(part);
  });

  // The tagger knows names from its own word list, which is mostly Western.
  // These are sent as they appear; the test records it so a better finder
  // shows up here.
  it.each(["Lunch with Adaeze Okafor on Friday", "Chinedu Eze commented on your post"])(
    "MISS: does not know the name in %j",
    async (line) => {
      expect(redactText(line, { findNames: await loadNameFinder() }).text).toBe(line);
    },
  );

  it.each([
    "Chrome File Edit View History Bookmarks Window Help",
    "Inbox 14  Starred  Snoozed  Sent  Drafts 3",
    "Pay bills  Transfer  Cards  Rewards",
    "Step 2 of 3 - Payment details",
    "Amount due: $84.20 - Due Dec 5, 2026",
    "November electricity bill",
    "Solid oak bookshelf, 5 shelves",
    "Review payment  Cancel",
    "Trending videos music gaming",
    "the bill is due on friday",
  ])("leaves a screen's ordinary words alone: %j", async (line) => {
    expect(redactText(line, { findNames: await loadNameFinder() }).text).toBe(line);
  });

  it("never removes a name the goal or a key name carries", async () => {
    const findNames = await loadNameFinder();
    const keep = ["Message Fenna Ashdown about the oak bookshelf on Swapnook", "Fenna Ashdown"];
    expect(redactText("Message sent to Fenna Ashdown", { keep, findNames }).text).toBe(
      "Message sent to Fenna Ashdown",
    );
    expect(redactText("You and Jordan Morales", { keep, findNames }).text).not.toContain("Jordan");
  });

  it("is used for every line of a payload", async () => {
    const payload = buildPayload(
      [item("Northfield Bank - Pay a bill", 0), item("Signed in as Jordan Morales", 1)],
      1536,
      960,
      ["Pay the electricity bill"],
      await loadNameFinder(),
    );
    expect(payload.lines[0]).toContain("Northfield Bank - Pay a bill");
    expect(payload.lines[1]).not.toContain("Jordan");
    expect(payload.redactions.name).toBeGreaterThanOrEqual(1);
  });
});

describe("the finder's guards", () => {
  it("keeps only capitalised tags of three letters or more", () => {
    expect(cleanName("Jordan Morales,")).toBe("Jordan Morales");
    expect(cleanName("bill")).toBeNull();
    expect(cleanName("Al")).toBeNull();
    expect(cleanName("  ")).toBeNull();
  });

  it("returns nothing, rather than failing the frame, when the tagger throws", () => {
    const finder = createNameFinder(() => {
      throw new Error("tagger broke");
    });
    expect(finder("Jordan Morales")).toEqual([]);
  });

  it("does not run the tagger on a line with no capital letter", () => {
    let calls = 0;
    const finder = createNameFinder(() => {
      calls += 1;
      return { people: () => ({ out: () => ["bill"] }) };
    });
    expect(finder("the bill is due on friday")).toEqual([]);
    expect(calls).toBe(0);
    expect(finder("Bill is due")).toEqual([]);
    expect(calls).toBe(1);
  });
});
