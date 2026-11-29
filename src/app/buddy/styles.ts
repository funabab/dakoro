/**
 * The DiceBear styles Buddy can wear (PRD 9.1 step 5), in the order the
 * picker shows them: characters and people alternate so the row looks
 * lively. This file is plain data with no imports, so the script that
 * draws the style faces and the planned credits page can both read it.
 *
 * `face` is the character that stands for the style in the picker.
 * `artist`, `licence` and `source` repeat each style's own `meta` block
 * (a test keeps them equal). `credit` is true when the licence requires
 * the artist to be credited in the app (CC BY 4.0).
 */
export const BUDDY_STYLES = [
  style("critters", "Critters", 0, "DiceBear", "CC0 1.0", "https://www.dicebear.com", false),
  style(
    "fun-emoji",
    "Emoji",
    5,
    "Davis Uche",
    "CC BY 4.0",
    "https://www.figma.com/community/file/968125295144990435",
    true,
  ),
  style(
    "adventurer",
    "Adventurers",
    4,
    "Lisa Wischofsky",
    "CC BY 4.0",
    "https://www.figma.com/community/file/1184595184137881796",
    true,
  ),
  style("sprouts", "Sprouts", 0, "DiceBear", "CC0 1.0", "https://www.dicebear.com", false),
  style(
    "avataaars",
    "People",
    4,
    "Pablo Stanley",
    "Free for personal and commercial use",
    "https://avataaars.com/",
    false,
  ),
  style(
    "pixel-art",
    "Pixel people",
    9,
    "DiceBear",
    "CC0 1.0",
    "https://www.figma.com/community/file/1198754108850888330",
    false,
  ),
  style("thumbs", "Blobs", 10, "DiceBear", "CC0 1.0", "https://www.dicebear.com", false),
  style(
    "big-smile",
    "Big smiles",
    15,
    "Ashley Seo",
    "CC BY 4.0",
    "https://www.figma.com/community/file/881358461963645496",
    true,
  ),
  style("moods", "Moods", 1, "DiceBear", "CC0 1.0", "https://www.dicebear.com", false),
  style(
    "adventurer-neutral",
    "Adventurer faces",
    9,
    "Lisa Wischofsky",
    "CC BY 4.0",
    "https://www.figma.com/community/file/1184595184137881796",
    true,
  ),
  style(
    "bottts-neutral",
    "Robots",
    4,
    "Pablo Stanley",
    "Free for personal and commercial use",
    "https://bottts.com/",
    false,
  ),
  style(
    "avataaars-neutral",
    "Faces",
    3,
    "Pablo Stanley",
    "Free for personal and commercial use.",
    "https://avataaars.com/",
    false,
  ),
  style(
    "pixel-art-neutral",
    "Pixel faces",
    0,
    "DiceBear",
    "CC0 1.0",
    "https://www.figma.com/community/file/1198754108850888330",
    false,
  ),
] as const;

export type BuddyStyleId = (typeof BUDDY_STYLES)[number]["id"];

/** The character at a position in a style's endless scroll. */
export function seedAt(style: BuddyStyleId, index: number) {
  return `${style}-${index}`;
}

function style<Id extends string>(
  id: Id,
  label: string,
  face: number,
  artist: string,
  licence: string,
  source: string,
  credit: boolean,
) {
  return { id, label, face, artist, licence, source, credit };
}
