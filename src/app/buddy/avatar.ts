import { Avatar, Style } from "@dicebear/core";
import { useEffect, useState } from "react";
import { CREDIT_STYLE_FACES, CREDIT_STYLE_LOADERS } from "#buddy-credit-styles";
import { BUDDY_STYLES as ALL_BUDDY_STYLES, type BuddyStyleId } from "./styles";

export { type BuddyStyleId, seedAt } from "./styles";

/**
 * Whether this build carries the CC BY 4.0 styles at all. Development always
 * does, so the design can be reviewed; a production build only with
 * `VITE_BUDDY_CC_BY_STYLES` (TECH-STACK 4). `vite.config.ts` makes the same
 * call and swaps `#buddy-credit-styles` for an empty module when they must not
 * ship; this constant decides the picker and the profile fallback.
 */
export const SHIP_CREDIT_STYLES =
  import.meta.env.DEV || import.meta.env.VITE_BUDDY_CC_BY_STYLES === "true";

/**
 * The styles this build may show. Keeping the credit-only ones out here (and
 * not just out of the picker) means a profile saved with one resolves to Eri
 * instead of requesting a style and a face that are no longer in the bundle.
 */
export function shippedBuddyStyles(shipCredit: boolean) {
  return shipCredit ? ALL_BUDDY_STYLES : ALL_BUDDY_STYLES.filter((style) => !style.credit);
}

/** The styles this build ships, in the picker's order. */
export const BUDDY_STYLES = shippedBuddyStyles(SHIP_CREDIT_STYLES);

/**
 * Each style's data is a separate chunk. It loads when the style is first
 * drawn (the user's own avatar, or a style chosen in the picker) and is
 * drawn in the browser, so opening the picker loads one style, not all.
 */
const LOADERS: Partial<Record<BuddyStyleId, () => Promise<unknown>>> = {
  critters: () => import("@dicebear/styles/critters.json"),
  sprouts: () => import("@dicebear/styles/sprouts.json"),
  avataaars: () => import("@dicebear/styles/avataaars.json"),
  "pixel-art": () => import("@dicebear/styles/pixel-art.json"),
  thumbs: () => import("@dicebear/styles/thumbs.json"),
  moods: () => import("@dicebear/styles/moods.json"),
  "bottts-neutral": () => import("@dicebear/styles/bottts-neutral.json"),
  "avataaars-neutral": () => import("@dicebear/styles/avataaars-neutral.json"),
  "pixel-art-neutral": () => import("@dicebear/styles/pixel-art-neutral.json"),
  ...CREDIT_STYLE_LOADERS,
};

/**
 * The picker's style buttons: one small drawing per style, made ahead of
 * time by `scripts/build-buddy-faces.mjs`, so showing the row of styles
 * loads no style data. The credit-only faces come from the swappable module,
 * so a production build without them emits none of their files.
 */
const BASE_FACES = import.meta.glob<string>(
  ["./faces/*.svg", "!./faces/{adventurer,adventurer-neutral,big-smile,fun-emoji}.svg"],
  { eager: true, import: "default", query: "?url" },
);
const FACES: Record<string, string> = { ...BASE_FACES, ...CREDIT_STYLE_FACES };

export function styleFace(id: BuddyStyleId): string {
  return FACES[`./faces/${id}.svg`] ?? "";
}

/**
 * Buddy's avatar: Eri, the mascot, until the user picks a DiceBear
 * character, and again whenever they choose Eri back (owner, round 4).
 */
export type BuddyAvatarChoice =
  | { kind: "eri" }
  | { kind: "dicebear"; style: BuddyStyleId; seed: string };

export const DEFAULT_BUDDY_AVATAR: BuddyAvatarChoice = { kind: "eri" };

/**
 * The account's stored avatar as the dashboard's type. The record keeps the
 * style as free text (the rules cap it, not enumerate it), so a style this
 * build no longer knows — including a CC BY style a production build must not
 * ship — falls back to Eri instead of drawing nothing.
 */
export function buddyAvatarFromProfile(
  avatar: { kind: "eri" } | { kind: "dicebear"; style: string; seed: string },
  styles: readonly { id: BuddyStyleId }[] = BUDDY_STYLES,
): BuddyAvatarChoice {
  if (avatar.kind === "eri") return DEFAULT_BUDDY_AVATAR;
  const style = styles.find((item) => item.id === avatar.style)?.id;
  return style ? { kind: "dicebear", style, seed: avatar.seed } : DEFAULT_BUDDY_AVATAR;
}

/** The name Buddy uses until the user gives one (PRD 9.1 step 5). */
export const DEFAULT_BUDDY_NAME = "Friend";

const loaded = new Map<BuddyStyleId, Style>();
const loading = new Map<BuddyStyleId, Promise<Style>>();
const drawn = new Map<string, string>();

function loadStyle(id: BuddyStyleId) {
  let request = loading.get(id);
  if (!request) {
    const load = LOADERS[id] ?? LOADERS.critters;
    if (!load) throw new Error(`No data for Buddy's ${id} style.`);
    request = load().then((module) => {
      const style = new Style((module as { default: unknown }).default);
      loaded.set(id, style);
      return style;
    });
    loading.set(id, request);
  }
  return request;
}

/** A style's data once it has loaded; `undefined` until then. */
export function useBuddyStyle(id: BuddyStyleId | undefined) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!id || loaded.has(id)) return;
    let live = true;
    void loadStyle(id).then(() => {
      if (live) setTick((n) => n + 1);
    });
    return () => {
      live = false;
    };
  }, [id]);
  return id ? loaded.get(id) : undefined;
}

/** One character as an image address. Drawn once, then remembered. */
export function drawAvatar(style: Style, id: BuddyStyleId, seed: string) {
  const key = `${id}/${seed}`;
  let uri = drawn.get(key);
  if (!uri) {
    uri = new Avatar(style, { seed }).toDataUri();
    drawn.set(key, uri);
  }
  return uri;
}
