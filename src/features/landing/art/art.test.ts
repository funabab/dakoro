import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  HERO_ART,
  ICON_ART,
  LANDING_ART,
  type LandingArtEntry,
  SECTION_ART,
  STICKER_ART,
} from "./art";
import { LANDING_PLACEHOLDERS } from "./placeholders.generated";

interface GeneratedFile {
  file: string;
  width: number;
  height: number;
  bytes: number;
}

/** The file list the build script probed with ffprobe when generating the art. */
const generatedFiles = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "art-files.generated.json"), "utf8"),
) as GeneratedFile[];

const byFile = new Map(generatedFiles.map((file) => [file.file, file]));

const GROUP_MODULES = ["hero-art.ts", "section-art.ts", "sticker-art.ts", "icon-art.ts"];

/** Split a width-described srcset into its (url, width) pairs. */
function parseSrcset(srcset: string): { url: string; width: number }[] {
  return srcset.split(",").map((token) => {
    const match = token.trim().match(/^(\S+) (\d+)w$/);
    expect(match, `malformed srcset token: ${token}`).not.toBeNull();
    return { url: match?.[1] ?? "", width: Number(match?.[2]) };
  });
}

/** The generated-files entry for an imported URL (dev paths and hashed build paths share the suffix). */
function generatedFor(url: string): GeneratedFile {
  const [path, query] = url.split("?");
  expect(query, `missing ?no-inline on ${url}`).toBe("no-inline");
  const found = [...byFile.values()].find((file) => path?.endsWith(file.file));
  expect(found, `no generated file matches ${url}`).toBeDefined();
  return found as GeneratedFile;
}

describe("landing art manifest", () => {
  it("covers every approved asset exactly once across the group maps", () => {
    const entries = Object.values(LANDING_ART) as LandingArtEntry[];
    expect(entries).toHaveLength(35);
    expect(Object.keys(HERO_ART)).toHaveLength(5);
    expect(Object.keys(SECTION_ART)).toHaveLength(5);
    expect(Object.keys(STICKER_ART)).toHaveLength(5);
    expect(Object.keys(ICON_ART)).toHaveLength(20);
    const grouped = [
      ...Object.values(HERO_ART),
      ...Object.values(SECTION_ART),
      ...Object.values(STICKER_ART),
      ...Object.values(ICON_ART),
    ].map((entry: LandingArtEntry) => entry.id);
    expect(new Set(grouped).size).toBe(35);
    expect(new Set(entries.map((entry) => entry.id)).size).toBe(35);
  });

  it.each(Object.values(LANDING_ART))(
    "gives $id descriptors matching its filenames",
    (entry: LandingArtEntry) => {
      const srcsets =
        entry.kind === "scene" ? [entry.avifSrcset, entry.webpSrcset] : [entry.webpSrcset];
      for (const srcset of srcsets) {
        for (const { url, width } of parseSrcset(srcset)) {
          expect(url).toContain(`-${width}w`);
          expect(generatedFor(url).width).toBe(width);
        }
      }
    },
  );

  it.each(Object.values(LANDING_ART))(
    "gives $id the dimensions of its largest file",
    (entry: LandingArtEntry) => {
      const widths =
        entry.kind === "scene"
          ? [...parseSrcset(entry.avifSrcset), ...parseSrcset(entry.webpSrcset)]
          : parseSrcset(entry.webpSrcset);
      const largest = Math.max(...widths.map(({ width }) => width));
      const largestFile = generatedFor(widths.find(({ width }) => width === largest)?.url ?? "");
      expect({ width: entry.width, height: entry.height }).toEqual({
        width: largestFile.width,
        height: largestFile.height,
      });
      expect(entry.src).toMatch(/\.webp(\?.*)?$/);
      expect(entry.src).toContain("?no-inline");
    },
  );

  it("references exactly the files the build produced, no stale or missing ones", () => {
    const referenced = new Set<string>();
    for (const entry of Object.values(LANDING_ART) as LandingArtEntry[]) {
      const srcsets =
        entry.kind === "scene" ? [entry.avifSrcset, entry.webpSrcset] : [entry.webpSrcset];
      for (const srcset of srcsets) {
        for (const { url } of parseSrcset(srcset)) referenced.add(generatedFor(url).file);
      }
    }
    expect([...referenced].sort()).toEqual([...byFile.keys()].sort());
  });

  it.each(Object.values(LANDING_ART))(
    "gives $id alt text or marks it decorative",
    (entry: LandingArtEntry) => {
      if (entry.kind === "decorative") {
        expect(entry.alt).toBe("");
        expect("avifSrcset" in entry).toBe(false);
        expect("placeholder" in entry).toBe(false);
      } else {
        expect(entry.alt.length).toBeGreaterThan(0);
        expect(entry.alt).toContain("Eri");
        expect(entry.alt).not.toMatch(/\bimage\b/i);
        expect(entry.placeholder).toMatch(/^data:image\/webp;base64,[A-Za-z0-9+/=]+$/);
      }
    },
  );

  it("covers exactly the scene ids with placeholders", () => {
    const sceneIds = Object.values(LANDING_ART)
      .filter(
        (entry): entry is Extract<LandingArtEntry, { kind: "scene" }> => entry.kind === "scene",
      )
      .map((entry) => entry.id)
      .sort();
    expect(Object.keys(LANDING_PLACEHOLDERS).sort()).toEqual(sceneIds);
    for (const entry of Object.values(LANDING_ART) as LandingArtEntry[]) {
      if (entry.kind === "scene") {
        expect(entry.placeholder).toBe(LANDING_PLACEHOLDERS[entry.id]);
      }
    }
  });

  it("marks only stickers and icons decorative", () => {
    const decorative = Object.values(LANDING_ART)
      .filter((entry) => entry.kind === "decorative")
      .map((entry) => entry.id);
    expect(decorative).toHaveLength(25);
  });

  it.each(GROUP_MODULES)("imports every asset in %s with ?no-inline", (module) => {
    const source = readFileSync(resolve(import.meta.dirname, module), "utf8");
    const specifiers = [...source.matchAll(/from "([^"]+)"/g)]
      .map((match) => match[1] ?? "")
      .filter((specifier) => specifier.startsWith("../../../assets/landing/"));
    expect(specifiers.length).toBeGreaterThan(0);
    for (const specifier of specifiers) {
      expect(specifier.endsWith("?no-inline")).toBe(true);
    }
  });
});
