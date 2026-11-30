import { describe, expect, it } from "vitest";
import { BUDDY_STYLES, buddyAvatarFromProfile, shippedBuddyStyles, styleFace } from "./avatar";
import { CREDIT_STYLE_FACES, CREDIT_STYLE_LOADERS } from "./credit-styles.empty";

describe("Buddy's avatar styles in a build", () => {
  it("lists every style when the build may show the CC BY ones", () => {
    const all = shippedBuddyStyles(true);
    expect(all.filter((style) => style.credit).map((style) => style.id)).toEqual([
      "fun-emoji",
      "adventurer",
      "big-smile",
      "adventurer-neutral",
    ]);
  });

  it("drops every CC BY style, and only those, when it may not", () => {
    const shipped = shippedBuddyStyles(false);
    expect(shipped.some((style) => style.credit)).toBe(false);
    expect(shipped).toHaveLength(shippedBuddyStyles(true).filter((style) => !style.credit).length);
    expect(shipped.map((style) => style.id)).toContain("critters");
    expect(shipped.map((style) => style.id)).not.toContain("adventurer");
  });

  it("has no CC BY data or faces in the production stub", () => {
    // This is the module vite.config.ts swaps in; if it carried data, the
    // production build would ship it again.
    expect(Object.keys(CREDIT_STYLE_LOADERS)).toEqual([]);
    expect(Object.keys(CREDIT_STYLE_FACES)).toEqual([]);
  });

  it("falls back to Eri for a profile style this build does not ship", () => {
    // A profile saved in a build that showed the CC BY styles, opened in a
    // production build that does not: the style is not in this build's list.
    expect(
      buddyAvatarFromProfile(
        { kind: "dicebear", style: "adventurer", seed: "Tola" },
        shippedBuddyStyles(false),
      ),
    ).toEqual({ kind: "eri" });
  });

  it("keeps a style this build does ship", () => {
    expect(buddyAvatarFromProfile({ kind: "dicebear", style: "critters", seed: "Tola" })).toEqual({
      kind: "dicebear",
      style: "critters",
      seed: "Tola",
    });
  });

  it("draws every shipped style's picker face", () => {
    for (const style of BUDDY_STYLES) {
      expect(styleFace(style.id), style.id).toBeTruthy();
    }
  });
});
