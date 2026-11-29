/**
 * Owner-approved illustrated cursor set (brand/cursors, committed to
 * `public/cursors/`). One image per mode with its hotspot, served from our
 * own origin — no runtime requests to Google. Small cursors at 28px with a
 * 56px @2x version (downscaled from the 256px originals); the Eri play
 * cursor at 34px with a 68px @2x version. Hotspots are rescaled from
 * `hotspots.json` (256-space: ÷9.142857 for 28px, ÷4.571429 for 56px,
 * ÷7.529412 for 34px, ÷3.764706 for 68px — rounded sensibly, centres
 * exact) and the arrow tip / fingertip was pixel-checked against the art.
 *
 * Swapping art in is trivial: drop new PNGs into `public/cursors/` and
 * update the file names and hotspot numbers here (and the matching
 * `cursor:` rules in `landing.css`, which plain CSS cannot import from
 * this manifest — keep them in sync).
 */
export interface CursorArt {
  /** 1x file served from the site root. */
  readonly file1x: string;
  /** 2x file served from the site root. */
  readonly file2x: string;
  /** Hotspot in the 1x file's pixels. */
  readonly hot1x: readonly [number, number];
  /** Hotspot in the 2x file's pixels. */
  readonly hot2x: readonly [number, number];
  /** System fallback when images cannot load. */
  readonly fallback: string;
}

export const CURSORS = {
  default: {
    file1x: "/cursors/cursor-default-28.png",
    file2x: "/cursors/cursor-default-56.png",
    hot1x: [3, 3],
    hot2x: [5, 5],
    fallback: "default",
  },
  link: {
    file1x: "/cursors/cursor-pointer-28.png",
    file2x: "/cursors/cursor-pointer-56.png",
    hot1x: [3, 3],
    hot2x: [5, 5],
    fallback: "pointer",
  },
  play: {
    file1x: "/cursors/cursor-play-34.png",
    file2x: "/cursors/cursor-play-68.png",
    hot1x: [20, 20],
    hot2x: [40, 40],
    fallback: "pointer",
  },
  grab: {
    file1x: "/cursors/cursor-grab-28.png",
    file2x: "/cursors/cursor-grab-56.png",
    hot1x: [14, 14],
    hot2x: [28, 28],
    fallback: "grab",
  },
  grabbing: {
    file1x: "/cursors/cursor-grabbing-28.png",
    file2x: "/cursors/cursor-grabbing-56.png",
    hot1x: [14, 14],
    hot2x: [28, 28],
    fallback: "grabbing",
  },
  text: {
    file1x: "/cursors/cursor-text-28.png",
    file2x: "/cursors/cursor-text-56.png",
    hot1x: [14, 14],
    hot2x: [28, 28],
    fallback: "text",
  },
} as const satisfies Record<string, CursorArt>;

export type CursorMode = keyof typeof CURSORS;
