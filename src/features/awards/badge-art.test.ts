import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { AWARD_IDS, AWARDS } from "~/lib/progress/catalog";
import {
  BADGE_ART,
  BADGE_ART_IDS,
  BADGE_ART_WIDTHS,
  BADGE_ICON_WIDTHS,
  BADGE_ICONS,
  BADGE_TIERS,
  badgeArt,
  badgeIcon,
  badgeTiersFor,
  ONE_OFF_BADGES,
} from "./badge-art";

interface GeneratedFile {
  file: string;
  width: number;
  height: number;
  bytes: number;
}

/** The file list `scripts/build-badge-art.mjs` probed when it built the art. */
const generated = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "badge-art-files.generated.json"), "utf8"),
) as GeneratedFile[];

const onDisk = readdirSync(resolve(import.meta.dirname, "../../assets/badges"))
  .filter((file) => /\.(avif|webp)$/.test(file))
  .sort();
const iconsOnDisk = readdirSync(resolve(import.meta.dirname, "../../assets/badges/icons")).sort();

describe("badge art manifest", () => {
  it("covers the whole approved catalog, with twelve one-off badges", () => {
    expect([...BADGE_ART_IDS].sort()).toEqual([...AWARD_IDS].sort());
    expect(BADGE_ART_IDS).toHaveLength(28);
    expect(ONE_OFF_BADGES.size).toBe(12);
    expect(BADGE_ART_IDS.filter((id) => !ONE_OFF_BADGES.has(id))).toHaveLength(16);
    expect(Object.keys(BADGE_ART)).toHaveLength(12 + 16 * 4);
    expect(Object.keys(BADGE_ICONS)).toHaveLength(28);
  });

  it("gives every award the tiers the catalog says it has", () => {
    for (const award of AWARDS) {
      const expected = award.tiers ? ["bronze", "silver", "gold", "diamond"] : ["one-off"];
      expect([...badgeTiersFor(award.id as (typeof BADGE_ART_IDS)[number])]).toEqual(expected);
    }
  });

  it("matches the generated files exactly, square at each width", () => {
    const badges = BADGE_ART_IDS.flatMap((id) =>
      badgeTiersFor(id).flatMap((tier) =>
        BADGE_ART_WIDTHS.flatMap((width) => [
          `${id}-${tier}-${width}w.avif`,
          `${id}-${tier}-${width}w.webp`,
        ]),
      ),
    ).sort();
    const icons = BADGE_ART_IDS.flatMap((id) =>
      BADGE_ICON_WIDTHS.flatMap((width) => [`${id}-${width}w.avif`, `${id}-${width}w.webp`]),
    ).sort();
    expect(generated.map((file) => file.file).sort()).toEqual(
      [...badges, ...icons.map((file) => `icons/${file}`)].sort(),
    );
    expect(onDisk).toEqual(badges);
    expect(iconsOnDisk).toEqual(icons);
    for (const file of generated) {
      const width = Number(file.file.match(/-(\d+)w\./)?.[1]);
      expect(file.width, file.file).toBe(width);
      expect(file.height, file.file).toBe(width);
      expect(file.bytes, file.file).toBeLessThan(40_000);
    }
  });

  it("points every srcset at its own badge, never inlined", () => {
    for (const id of BADGE_ART_IDS) {
      for (const tier of badgeTiersFor(id)) {
        const art = badgeArt(id, tier);
        for (const [format, set] of [
          ["avif", art.avifSrcset],
          ["webp", art.webpSrcset],
        ] as const) {
          const urls = set.split(", ").map((token) => token.split(" "));
          expect(urls.map(([, width]) => width)).toEqual(BADGE_ART_WIDTHS.map((w) => `${w}w`));
          for (const [url, width] of urls) {
            expect(url).toContain(`${id}-${tier}-${width}.${format}`);
            expect(url?.startsWith("data:")).toBe(false);
          }
        }
        expect(art.src).toContain(`${id}-${tier}-256w.webp`);
      }
      const icon = badgeIcon(id);
      expect(icon.avifSrcset).toContain(`${id}-128w.avif`);
      expect(icon.src).toContain(`${id}-128w.webp`);
    }
  });

  it("refuses a tier an award does not have", () => {
    expect(() => badgeArt("first-anchor", "gold")).toThrow();
    expect(() => badgeArt("anchored", "one-off")).toThrow();
    expect(() => badgeArt("nope", "bronze")).toThrow();
    expect(new Set(BADGE_TIERS)).toEqual(
      new Set(["one-off", "bronze", "silver", "gold", "diamond"]),
    );
  });
});
