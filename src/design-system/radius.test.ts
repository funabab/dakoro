import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const tokens = readFileSync(resolve(import.meta.dirname, "tokens.css"), "utf8");

describe("design system radius tracks", () => {
  it.each(["xs", "sm", "md", "lg", "xl", "pill"])(
    "gives control %s one symmetric radius",
    (size) => {
      const value = tokens.match(new RegExp(`--radius-control-${size}:\\s*([^;]+);`))?.[1];
      expect(value).toMatch(/^\d+px$/);
    },
  );

  it.each(["bubble", "sticker", "frame", "example-card", "marketing-panel", "marquee-chip"])(
    "keeps %s corner differences within 5px",
    (shape) => {
      const value = tokens.match(new RegExp(`--radius-deco-${shape}:\\s*([^;]+);`))?.[1] ?? "";
      expect(value).toMatch(/^\d+px(?: \d+px){3}$/);
      const corners = value.split(" ").map(Number.parseFloat);
      const difference = Math.max(...corners) - Math.min(...corners);
      expect(difference).toBeGreaterThan(0);
      expect(difference).toBeLessThanOrEqual(5);
    },
  );
});
