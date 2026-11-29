import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const APP = resolve(import.meta.dirname);

/**
 * The landing sticker art, by any route: the sticker manifest, the landing
 * art barrel that re-exports it, or the image files themselves.
 */
const LANDING_STICKERS = [
  /landing\/sticker-art/,
  /landing\/art["']/,
  /assets\/landing\/stickers\//,
  /\bSTICKER_ART\b/,
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((item) => {
    const path = join(dir, item.name);
    if (item.isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx|css)$/.test(item.name) && !/\.test\.tsx?$/.test(item.name) ? [path] : [];
  });
}

describe("app screens and the landing stickers", () => {
  it("finds the app's source files", () => {
    expect(sourceFiles(APP).length).toBeGreaterThan(20);
  });

  it("never draws a landing sticker: Eri comes from src/assets/eri/", () => {
    const offenders = sourceFiles(APP).filter((path) => {
      const source = readFileSync(path, "utf8");
      return LANDING_STICKERS.some((pattern) => pattern.test(source));
    });
    expect(offenders.map((path) => relative(APP, path))).toEqual([]);
  });
});
