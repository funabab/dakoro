import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { Avatar, Style } from "@dicebear/core";
import { describe, expect, it } from "vitest";
import { BUDDY_STYLES, seedAt } from "./styles";

const require = createRequire(import.meta.url);

function definition(id: string) {
  return JSON.parse(readFileSync(require.resolve(`@dicebear/styles/${id}.json`), "utf8"));
}

describe("Buddy's avatar styles", () => {
  it("lists each style once", () => {
    const ids = BUDDY_STYLES.map((style) => style.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(BUDDY_STYLES)("$id repeats the licence in the style's own data", (style) => {
    const { meta } = definition(style.id);
    expect(style.artist).toBe(meta.creator.name);
    expect(style.licence).toBe(meta.license.name);
    expect(style.source).toBe(meta.source.url);
    expect(style.credit).toBe(meta.license.name.startsWith("CC BY"));
  });

  it.each(BUDDY_STYLES)("$id has an up-to-date face for the picker", (style) => {
    const drawn = new Avatar(new Style(definition(style.id)), {
      seed: seedAt(style.id, style.face),
    }).toString();
    const saved = readFileSync(`src/shared/buddy/faces/${style.id}.svg`, "utf8");
    expect(saved).toBe(`${drawn}\n`);
  });
});
