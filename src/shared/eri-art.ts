/**
 * The owner-approved Eri pose set (rounds 7 to 9, plus the error-page poses),
 * as web-optimised images.
 *
 * Six head-and-shoulders poses framed for a circular avatar, two walk
 * frames that face right, a perching pose, seven standing poses (wave,
 * think, cheer, oops, point, sad and lost) and a sitting, sleeping pose.
 * Sad carries the full-page errors and lost the 404; the walk frames and
 * the standing poses share one scale and baseline, so they can swap in
 * place on the trail; sleep sits on the same baseline. Files live under
 * `src/assets/eri/` as `<id>-<width>w.avif` and `.webp`; regenerate them
 * with `node scripts/build-eri-art.mjs --src <eri-art-dir>`.
 *
 * Every import carries `?no-inline`, so Vite emits hashed files instead of
 * inlining the small ones as base64 (see TECH-STACK 15).
 */

const FILES = import.meta.glob<string>("../assets/eri/*.{avif,webp}", {
  eager: true,
  import: "default",
  query: "?no-inline",
});

export const ERI_ART_IDS = [
  "eri-head-calm",
  "eri-head-curious",
  "eri-head-thinking",
  "eri-head-talking",
  "eri-head-cheer",
  "eri-head-oops",
  "eri-walk-a",
  "eri-walk-b",
  "eri-perch",
  "eri-oops",
  "eri-wave",
  "eri-think",
  "eri-cheer",
  "eri-sleep",
  "eri-point",
  "eri-sad",
  "eri-lost",
] as const;

/** Stable ids of the Eri pose set. Misspelled ids fail to type-check. */
export type EriArtId = (typeof ERI_ART_IDS)[number];

export const ERI_ART_WIDTHS = [256, 512] as const;

/** One pose: square, transparent, decorative (no alt text). */
export interface EriArtEntry {
  readonly id: EriArtId;
  /** Intrinsic dimensions of the largest variant. */
  readonly width: number;
  readonly height: number;
  /** Width-described srcsets, AVIF first with WebP as the fallback format. */
  readonly avifSrcset: string;
  readonly webpSrcset: string;
  /** Fallback src: the largest WebP variant. */
  readonly src: string;
}

function file(id: EriArtId, width: number, format: "avif" | "webp") {
  const url = FILES[`../assets/eri/${id}-${width}w.${format}`];
  if (!url) throw new Error(`Missing Eri art: ${id}-${width}w.${format}`);
  return url;
}

function srcset(id: EriArtId, format: "avif" | "webp") {
  return ERI_ART_WIDTHS.map((width) => `${file(id, width, format)} ${width}w`).join(", ");
}

function entry(id: EriArtId): EriArtEntry {
  return {
    id,
    width: 512,
    height: 512,
    avifSrcset: srcset(id, "avif"),
    webpSrcset: srcset(id, "webp"),
    src: file(id, 512, "webp"),
  };
}

/** Every pose by stable id. */
export const ERI_ART = Object.fromEntries(ERI_ART_IDS.map((id) => [id, entry(id)])) as Record<
  EriArtId,
  EriArtEntry
>;
