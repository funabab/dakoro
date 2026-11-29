import type { BuddyStyleId } from "./styles";

/**
 * The production stub for `credit-styles.ts`: no CC BY style data and no
 * pre-drawn faces are in the module graph, so none of them reach `dist`.
 * TECH-STACK 4 keeps them out until the credits page exists.
 */
export const CREDIT_STYLE_LOADERS: Partial<Record<BuddyStyleId, () => Promise<unknown>>> = {};

export const CREDIT_STYLE_FACES: Partial<Record<BuddyStyleId, string>> = {};
