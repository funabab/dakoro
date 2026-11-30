import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SHIP_CC_BY_AVATAR_STYLES } from "../../config/credit-styles";
import { BUDDY_STYLES } from "../../shared/buddy/styles";
import { FILM_CREDIT_NAME } from "../landing/film";
import { AVATAR_CREDITS, CREDIT_GROUPS } from "./credits";

const all = CREDIT_GROUPS.flatMap((group) => group.credits);
const named = (name: string) => all.find((credit) => credit.name === name);

describe("the credits page's list", () => {
  it("credits every avatar style the picker can offer, with its artist and licence", () => {
    expect(AVATAR_CREDITS).toHaveLength(BUDDY_STYLES.length);
    for (const style of BUDDY_STYLES) {
      const credit = AVATAR_CREDITS.find(
        (item) => item.source === style.source && item.by === style.artist,
      );
      expect(credit, `${style.id} is credited`).toBeDefined();
    }
  });

  it("names the artist, the licence and a source for each CC BY style, as the licence asks", () => {
    const required = BUDDY_STYLES.filter((style) => style.credit);
    expect(required.map((style) => style.id).sort()).toEqual([
      "adventurer",
      "adventurer-neutral",
      "big-smile",
      "fun-emoji",
    ]);
    for (const style of required) {
      const credit = AVATAR_CREDITS.find(
        (item) => item.by === style.artist && item.source === style.source,
      );
      expect(credit?.licence).toBe("CC BY 4.0");
      expect(credit?.licenceUrl).toBe("https://creativecommons.org/licenses/by/4.0/");
      expect(credit?.source).toMatch(/^https:\/\//);
    }
    // The styles ship only because this page credits them.
    expect(SHIP_CC_BY_AVATAR_STYLES).toBe(true);
  });

  it("credits the emoji, the film, the fonts, the confetti and the voice", () => {
    expect(named("Noto Animated Emoji")).toMatchObject({ by: "Google", licence: "CC BY 4.0" });
    expect(named("Noto Emoji")?.licence).toBe("Apache 2.0");
    expect(named(FILM_CREDIT_NAME)).toMatchObject({ by: "Blender Studio", licence: "CC BY 4.0" });
    expect(named("canvas-confetti")?.licence).toBe("ISC");
    expect(named("Phonon 31M")?.licence).toBe("Apache 2.0");
    expect(named("FluidR3 GM")).toMatchObject({ by: "Frank Wen", licence: "MIT" });
    for (const font of ["Baloo 2", "Atkinson Hyperlegible Next", "Caveat"]) {
      expect(named(font)?.licence).toBe("SIL Open Font License 1.1");
    }
  });

  it("groups the list by kind, tools and models first, plain software last", () => {
    expect(CREDIT_GROUPS.map((group) => group.id)).toEqual([
      "ai",
      "sound",
      "avatars",
      "fonts",
      "emoji",
      "media",
      "interface",
      "software",
    ]);
  });

  it("names Google's models and services as used under their terms, not licensed", () => {
    const services = CREDIT_GROUPS.find((group) => group.id === "ai");
    expect(services?.credits.map((credit) => credit.name)).toEqual([
      "Gemini Nano",
      "Gemini Developer API",
      "Firebase",
      "reCAPTCHA Enterprise",
    ]);
    for (const credit of services?.credits ?? []) {
      expect(credit.by).toBe("Google");
      expect(credit.licence, credit.name).toMatch(/^Used under /);
      expect(credit.licenceUrl, credit.name).toMatch(/^https:\/\//);
    }
    expect(services?.note).toContain("Document Picture-in-Picture");
  });

  it("says how the CC BY emoji were changed, as the licence asks", () => {
    expect(named("Noto Animated Emoji")?.use).toMatch(/smaller.*every other frame/);
  });

  it("gives every entry a maker and a licence, and never lists one twice", () => {
    for (const credit of all) {
      expect(credit.by.trim(), credit.name).not.toBe("");
      expect(credit.licence.trim(), credit.name).not.toBe("");
    }
    const names = all.map((credit) => credit.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it("covers every runtime dependency that ships its own code or art", () => {
    const manifest = JSON.parse(readFileSync("package.json", "utf8")) as {
      dependencies: Record<string, string>;
    };
    const text = JSON.stringify(CREDIT_GROUPS).toLowerCase();
    const expected: Record<string, string> = {
      "@dicebear/core": "dicebear",
      "@fontsource-variable/baloo-2": "baloo 2",
      "@fontsource-variable/caveat": "caveat",
      "@fontsource-variable/atkinson-hyperlegible-next": "atkinson hyperlegible next",
      "@heroui/react": "heroui",
      "@hugeicons/react": "hugeicons",
      "@tanstack/react-router": "tanstack",
      "canvas-confetti": "canvas-confetti",
      "date-fns": "date-fns",
      firebase: "firebase",
      ics: "ics",
      lenis: "lenis",
      motion: "motion",
      "phonon-tts": "phonon-tts",
      "@paddleocr/paddleocr-js": "paddleocr.js",
      "onnxruntime-web": "onnx runtime web",
      compromise: "compromise",
      react: "react",
      "react-aria-components": "react aria",
      rrule: "rrule",
      tailwindcss: "tailwind css",
      "timezones-ical-library": "timezones-ical-library",
      "tw-animate-css": "tw-animate-css",
      xstate: "xstate",
      zod: "zod",
    };
    for (const [dependency, words] of Object.entries(expected)) {
      expect(manifest.dependencies[dependency], `${dependency} is a dependency`).toBeDefined();
      expect(text, `${dependency} is credited`).toContain(words);
    }
  });
});
