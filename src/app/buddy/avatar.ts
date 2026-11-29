import { Avatar, Style } from "@dicebear/core";
import { useEffect, useState } from "react";
import { BUDDY_STYLES, type BuddyStyleId } from "./styles";

export { BUDDY_STYLES, type BuddyStyleId, seedAt } from "./styles";

/**
 * Each style's data is a separate chunk. It loads when the style is first
 * drawn (the user's own avatar, or a style chosen in the picker) and is
 * drawn in the browser, so opening the picker loads one style, not all.
 */
const LOADERS = {
  critters: () => import("@dicebear/styles/critters.json"),
  "fun-emoji": () => import("@dicebear/styles/fun-emoji.json"),
  adventurer: () => import("@dicebear/styles/adventurer.json"),
  sprouts: () => import("@dicebear/styles/sprouts.json"),
  avataaars: () => import("@dicebear/styles/avataaars.json"),
  "pixel-art": () => import("@dicebear/styles/pixel-art.json"),
  thumbs: () => import("@dicebear/styles/thumbs.json"),
  "big-smile": () => import("@dicebear/styles/big-smile.json"),
  moods: () => import("@dicebear/styles/moods.json"),
  "adventurer-neutral": () => import("@dicebear/styles/adventurer-neutral.json"),
  "bottts-neutral": () => import("@dicebear/styles/bottts-neutral.json"),
  "avataaars-neutral": () => import("@dicebear/styles/avataaars-neutral.json"),
  "pixel-art-neutral": () => import("@dicebear/styles/pixel-art-neutral.json"),
} satisfies Record<BuddyStyleId, () => Promise<unknown>>;

/**
 * The picker's style buttons: one small drawing per style, made ahead of
 * time by `scripts/build-buddy-faces.mjs`, so showing the row of styles
 * loads no style data.
 */
const FACES = import.meta.glob<string>("./faces/*.svg", {
  eager: true,
  import: "default",
  query: "?url",
});

export function styleFace(id: BuddyStyleId) {
  return FACES[`./faces/${id}.svg`];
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
 * build no longer knows falls back to Eri instead of drawing nothing.
 */
export function buddyAvatarFromProfile(
  avatar: { kind: "eri" } | { kind: "dicebear"; style: string; seed: string },
): BuddyAvatarChoice {
  if (avatar.kind === "eri") return DEFAULT_BUDDY_AVATAR;
  const style = BUDDY_STYLES.find((item) => item.id === avatar.style)?.id;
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
    request = (LOADERS[id] ?? LOADERS.critters)().then((module) => {
      const style = new Style(module.default);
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
