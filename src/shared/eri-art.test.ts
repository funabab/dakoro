import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ERI_ART, ERI_ART_IDS, ERI_ART_WIDTHS } from "./eri-art";

interface GeneratedFile {
  file: string;
  width: number;
  height: number;
  bytes: number;
}

/** The file list `scripts/build-eri-art.mjs` probed when it built the art. */
const generated = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "eri-art-files.generated.json"), "utf8"),
) as GeneratedFile[];

const onDisk = readdirSync(resolve(import.meta.dirname, "../assets/eri")).sort();

describe("Eri art manifest", () => {
  it("has an entry for each of the seventeen approved poses", () => {
    expect(Object.keys(ERI_ART).sort()).toEqual([...ERI_ART_IDS].sort());
    expect(ERI_ART_IDS).toHaveLength(17);
  });

  it("matches the generated files exactly, square at each width", () => {
    const expected = ERI_ART_IDS.flatMap((id) =>
      ERI_ART_WIDTHS.flatMap((width) => [`${id}-${width}w.avif`, `${id}-${width}w.webp`]),
    ).sort();
    expect(generated.map((file) => file.file).sort()).toEqual(expected);
    expect(onDisk).toEqual(expected);
    for (const file of generated) {
      const width = Number(file.file.match(/-(\d+)w\./)?.[1]);
      expect(file.width, file.file).toBe(width);
      expect(file.height, file.file).toBe(width);
      expect(file.bytes, file.file).toBeLessThan(60_000);
    }
  });

  it("points every srcset at its own pose, never inlined", () => {
    for (const id of ERI_ART_IDS) {
      const art = ERI_ART[id];
      for (const [format, set] of [
        ["avif", art.avifSrcset],
        ["webp", art.webpSrcset],
      ] as const) {
        const urls = set.split(", ").map((token) => token.split(" "));
        expect(urls.map(([, width]) => width)).toEqual(ERI_ART_WIDTHS.map((w) => `${w}w`));
        for (const [url, width] of urls) {
          expect(url).toContain(`${id}-${width}.${format}`);
          expect(url?.startsWith("data:")).toBe(false);
        }
      }
      expect(art.src).toContain(`${id}-512w.webp`);
    }
  });
});
