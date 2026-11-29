import type { BuddyStyleId } from "./styles";

/**
 * The data and picker faces of the styles whose licence requires a credit
 * (CC BY 4.0: Adventurer, Adventurer Neutral, Fun Emoji, Big Smile). They live
 * in one module so a build that must not ship them can swap this file for
 * `credit-styles.empty.ts` in `vite.config.ts`: TECH-STACK 4 keeps them out of
 * production until the credits page exists, and an eager glob or a dynamic
 * import would otherwise put every one of their files in `dist`.
 */
export const CREDIT_STYLE_LOADERS: Partial<Record<BuddyStyleId, () => Promise<unknown>>> = {
  "fun-emoji": () => import("@dicebear/styles/fun-emoji.json"),
  adventurer: () => import("@dicebear/styles/adventurer.json"),
  "big-smile": () => import("@dicebear/styles/big-smile.json"),
  "adventurer-neutral": () => import("@dicebear/styles/adventurer-neutral.json"),
};

/** The four styles' pre-drawn faces, imported only when this module ships. */
export const CREDIT_STYLE_FACES: Partial<Record<BuddyStyleId, string>> = import.meta.glob<string>(
  "./faces/{adventurer,adventurer-neutral,big-smile,fun-emoji}.svg",
  { eager: true, import: "default", query: "?url" },
);
