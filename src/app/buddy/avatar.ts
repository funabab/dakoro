import { Avatar, Style } from "@dicebear/core";
import { useEffect, useState } from "react";

/**
 * The DiceBear styles Buddy can wear (PRD 9.1 step 5): characters, not
 * portraits of people, all free to use without attribution (CC0, and
 * Bottts' own free licence). Each style's data is a separate chunk that
 * loads when it is first shown, and is drawn in the browser. `face` is the
 * character that stands for the style in the picker.
 */
export const BUDDY_STYLES = [
  { id: "thumbs", label: "Blobs", face: 10, load: () => import("@dicebear/styles/thumbs.json") },
  {
    id: "critters",
    label: "Critters",
    face: 0,
    load: () => import("@dicebear/styles/critters.json"),
  },
  { id: "moods", label: "Moods", face: 1, load: () => import("@dicebear/styles/moods.json") },
  { id: "sprouts", label: "Sprouts", face: 0, load: () => import("@dicebear/styles/sprouts.json") },
  {
    id: "bottts-neutral",
    label: "Robots",
    face: 2,
    load: () => import("@dicebear/styles/bottts-neutral.json"),
  },
] as const;

export type BuddyStyleId = (typeof BUDDY_STYLES)[number]["id"];

/**
 * Buddy's avatar: Eri, the mascot, until the user picks a DiceBear
 * character, and again whenever they choose Eri back (owner, round 4).
 */
export type BuddyAvatarChoice =
  | { kind: "eri" }
  | { kind: "dicebear"; style: BuddyStyleId; seed: string };

export const DEFAULT_BUDDY_AVATAR: BuddyAvatarChoice = { kind: "eri" };

/** The name Buddy uses until the user gives one (PRD 9.1 step 5). */
export const DEFAULT_BUDDY_NAME = "Friend";

/** The character at a position in a style's endless scroll. */
export function seedAt(style: BuddyStyleId, index: number) {
  return `${style}-${index}`;
}

const loaded = new Map<BuddyStyleId, Style>();
const loading = new Map<BuddyStyleId, Promise<Style>>();
const drawn = new Map<string, string>();

function loadStyle(id: BuddyStyleId) {
  let request = loading.get(id);
  if (!request) {
    const source = BUDDY_STYLES.find((style) => style.id === id) ?? BUDDY_STYLES[0];
    request = source.load().then((module) => {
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
