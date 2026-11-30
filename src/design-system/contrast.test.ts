import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "./contrast";

const tokensCss = readFileSync(resolve(import.meta.dirname, "tokens.css"), "utf8");

const neutralSurfaces = [
  "background",
  "surface",
  "surface-secondary",
  "surface-tertiary",
  "surface-hover",
  "overlay",
  "default",
  "default-hover",
  "field-background",
  "field-hover",
  "field-focus",
  "segment",
];

const statuses = ["accent", "success", "warning", "danger"];
const softFills = ["default", ...statuses].flatMap((token) => [
  `${token}-soft`,
  `${token}-soft-hover`,
]);

function readTheme(mode: "light" | "dark") {
  const tokens = new Map<string, string>();
  for (const [, selectors, body] of tokensCss.matchAll(/([^{}]+)\{([^{}]+)\}/g)) {
    if (!selectors?.includes(`[data-theme="${mode}"]`) || !body) continue;
    for (const [, name, value] of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) {
      if (name && value) tokens.set(name, value.trim());
    }
  }

  function color(name: string): string {
    const value = tokens.get(name);
    const alias = value?.match(/^var\(--([\w-]+)\)$/)?.[1];
    if (alias) return color(alias);
    if (!value || !/^#[\da-f]{6}$/i.test(value)) throw new Error(`Missing sRGB token --${name}`);
    return value;
  }

  return color;
}

describe.each(["light", "dark"] as const)("%s theme contrast", (mode) => {
  const color = readTheme(mode);
  const measure = (foreground: string, background: string) =>
    contrastRatio(color(foreground), color(background));

  it.each(neutralSurfaces)("keeps ink, muted text and links readable on %s", (surface) => {
    for (const token of ["foreground", "muted", "link"]) {
      expect(measure(token, surface), `--${token} on --${surface}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(["secondary", "peel", ...statuses])("keeps %s readable on paper", (token) => {
    expect(measure(token, "background")).toBeGreaterThanOrEqual(4.5);
  });

  it.each([...neutralSurfaces, ...softFills])(
    "keeps teal and peel ink readable on %s",
    (surface) => {
      for (const token of ["secondary-ink", "peel-ink"]) {
        expect(measure(token, surface), `--${token} on --${surface}`).toBeGreaterThanOrEqual(4.5);
      }
    },
  );

  it.each(softFills)("keeps muted text readable on %s", (surface) => {
    expect(measure("muted", surface)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["foreground", ...statuses])("keeps the solid %s badge dot visible", (fill) => {
    for (const background of [...neutralSurfaces, ...softFills]) {
      expect(measure(fill, background), `--${fill} dot on --${background}`).toBeGreaterThanOrEqual(
        3,
      );
    }
  });

  it("keeps text readable on a secondary fill", () => {
    expect(measure("secondary-foreground", "secondary")).toBeGreaterThanOrEqual(4.5);
  });

  it.each(statuses)("keeps %s labels readable on solid, soft and hover fills", (token) => {
    for (const fill of [token, `${token}-hover`]) {
      expect(measure(`${token}-foreground`, fill), fill).toBeGreaterThanOrEqual(4.5);
    }
    for (const fill of [`${token}-soft`, `${token}-soft-hover`, ...neutralSurfaces]) {
      expect(measure(`${token}-soft-foreground`, fill), fill).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(neutralSurfaces)(
    "keeps boundaries, focus and selected controls visible on %s",
    (surface) => {
      for (const token of [
        "border",
        "border-hover",
        "field-border",
        "separator",
        "focus",
        ...statuses,
      ]) {
        expect(measure(token, surface), `--${token} on --${surface}`).toBeGreaterThanOrEqual(3);
      }
    },
  );
});
