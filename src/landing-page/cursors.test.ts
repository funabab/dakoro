import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CURSORS, type CursorMode } from "./cursors";

const PUBLIC_DIR = join(__dirname, "..", "..", "public");

/** Read PNG width/height from the IHDR chunk (no image library needed). */
function pngSize(path: string): { width: number; height: number } {
  const bytes = readFileSync(path);
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (!bytes.subarray(0, 8).equals(signature) || bytes.toString("ascii", 12, 16) !== "IHDR") {
    throw new Error(`${path} is not a PNG`);
  }
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

const EXPECTED: Record<CursorMode, { size1x: number; size2x: number }> = {
  default: { size1x: 28, size2x: 56 },
  link: { size1x: 28, size2x: 56 },
  play: { size1x: 34, size2x: 68 },
  grab: { size1x: 28, size2x: 56 },
  grabbing: { size1x: 28, size2x: 56 },
  text: { size1x: 28, size2x: 56 },
};

describe("cursor art", () => {
  for (const mode of Object.keys(CURSORS) as CursorMode[]) {
    const art = CURSORS[mode];
    it(`${mode} ships both densities at the right size`, () => {
      const path1x = join(PUBLIC_DIR, art.file1x);
      const path2x = join(PUBLIC_DIR, art.file2x);
      expect(existsSync(path1x), art.file1x).toBe(true);
      expect(existsSync(path2x), art.file2x).toBe(true);
      const expected = EXPECTED[mode];
      expect(pngSize(path1x)).toEqual({ width: expected.size1x, height: expected.size1x });
      expect(pngSize(path2x)).toEqual({ width: expected.size2x, height: expected.size2x });
    });

    it(`${mode} hotspots sit inside their files`, () => {
      for (const [file, hot, size] of [
        [art.file1x, art.hot1x, EXPECTED[mode].size1x],
        [art.file2x, art.hot2x, EXPECTED[mode].size2x],
      ] as const) {
        expect(hot[0], `${file} x`).toBeGreaterThanOrEqual(0);
        expect(hot[0], `${file} x`).toBeLessThan(size);
        expect(hot[1], `${file} y`).toBeGreaterThanOrEqual(0);
        expect(hot[1], `${file} y`).toBeLessThan(size);
      }
      expect(art.fallback.length).toBeGreaterThan(0);
    });
  }
});
