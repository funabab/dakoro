import { describe, expect, it } from "vitest";
import { createReplyChunker } from "./chunker";

function chunksOf(parts: readonly string[], clauseChars?: number): string[] {
  const chunker = createReplyChunker(clauseChars === undefined ? {} : { clauseChars });
  return [...parts.flatMap((part) => chunker.push(part)), ...chunker.flush()];
}

describe("the reply chunker", () => {
  it("splits sentences as they arrive and flushes the last one", () => {
    const chunker = createReplyChunker();
    expect(chunker.push("Nice plan. Go get ")).toEqual(["Nice plan."]);
    expect(chunker.push("lesson 4.")).toEqual([]);
    expect(chunker.flush()).toEqual(["Go get lesson 4."]);
  });

  it("waits for the whitespace after a full stop, even across deltas", () => {
    // "3." must not be read as a sentence end before "14" arrives.
    const chunker = createReplyChunker();
    expect(chunker.push("It costs 3.")).toEqual([]);
    expect(chunker.push("14 dollars. ")).toEqual(["It costs 3.14 dollars."]);
  });

  it("does not cut abbreviations or initialisms", () => {
    expect(chunksOf(["Dr. Smith met J. Doe at 10. Then they talked. Done. "])).toEqual([
      "Dr. Smith met J. Doe at 10.",
      "Then they talked.",
      "Done.",
    ]);

    expect(chunksOf(["Use e.g. the U.S. spelling. That is all. "])).toEqual([
      "Use e.g. the U.S. spelling.",
      "That is all.",
    ]);
  });

  it("splits after No. and month or weekday names at a sentence end", () => {
    expect(chunksOf(["Phone? No. Back to the bill. "])).toEqual([
      "Phone?",
      "No.",
      "Back to the bill.",
    ]);
    expect(chunksOf(["We meet Sat. Then we plan. "])).toEqual(["We meet Sat.", "Then we plan."]);
    expect(chunksOf(["It happened in Mar. That was all. "])).toEqual([
      "It happened in Mar.",
      "That was all.",
    ]);
    expect(chunksOf(["See No. 5 for details. Then call. "])).toEqual([
      "See No. 5 for details.",
      "Then call.",
    ]);
  });

  it("leaves numbers, versions and thousands alone", () => {
    expect(chunksOf(["Version 1.2.3 shipped with 1,234 items. It worked. "])).toEqual([
      "Version 1.2.3 shipped with 1,234 items.",
      "It worked.",
    ]);
  });

  it("splits a long clause at a comma or semicolon, never mid-word", () => {
    const chunks = chunksOf(
      [
        "You could open the first document, then check the second one, and then write a short summary",
        " before you stop. ",
      ],
      40,
    );
    expect(chunks).toEqual([
      "You could open the first document, then check the second one,",
      "and then write a short summary before you stop.",
    ]);
    for (const chunk of chunks) {
      expect(chunk).not.toMatch(/\s$/);
      expect(chunk).not.toMatch(/^\s/);
    }
  });

  it("keeps every word, in order, however the deltas fall", () => {
    const text =
      "You said the bill was confusing, and I get that. Start with the account page, then the payment form. " +
      "One step at a time, and the rest can wait. You've got this.";
    const chunker = createReplyChunker({ clauseChars: 50 });
    const chunks: string[] = [];
    // Cut mid-word on purpose: a delta boundary is not a chunk boundary.
    for (let index = 0; index < text.length; index += 7) {
      chunks.push(...chunker.push(text.slice(index, index + 7)));
    }
    chunks.push(...chunker.flush());
    expect(chunks.join(" ").replace(/\s+/g, " ")).toBe(text.replace(/\s+/g, " ").trim());
  });
});
