import { z } from "zod";

/**
 * The name Buddy calls the user by, and Buddy's look, stored on `users/{uid}`
 * (PRD 9.1 step 5). Buddy itself is always called Buddy. This module stays
 * free of Firebase so screens and their tests can read the schema and the
 * defaults without loading the SDK.
 *
 * The limits match `isProfileText` in `firestore.rules`: text is trimmed,
 * non-empty and capped. Firestore's string `size()` counts UTF-16 code units
 * (JS string length), while Zod 4's `.max()` counts code points, so the cap is
 * a `.length` refine: a rules test pins 20 emoji at the 40 cap, and 21 is
 * rejected on both sides. `.trim()` runs before the check, and the app writes
 * the trimmed value, so surrounding spaces never reach the rules' own limit.
 */
export const BUDDY_USER_NAME_MAX = 40;
export const BUDDY_AVATAR_TEXT_MAX = 64;

function profileText(maxLength: number) {
  return z
    .string()
    .trim()
    .min(1, "Buddy needs something to call you.")
    .refine((value) => value.length <= maxLength, {
      message: `Use at most ${maxLength} characters.`,
    });
}

export const buddyProfileSchema = z.object({
  userName: profileText(BUDDY_USER_NAME_MAX),
  avatar: z.object({
    style: profileText(BUDDY_AVATAR_TEXT_MAX),
    seed: profileText(BUDDY_AVATAR_TEXT_MAX),
  }),
});

export type BuddyProfile = z.infer<typeof buddyProfileSchema>;

/**
 * What Skip writes on the Buddy setup step (PRD 9.1: everything has a default,
 * so Skip is always available). The default name is "Friend" ("Hello,
 * Friend"); the look is the DiceBear style the app already bundles, with a
 * fixed seed so every skipped account starts from the same Buddy.
 */
export const DEFAULT_BUDDY_PROFILE: BuddyProfile = {
  userName: "Friend",
  avatar: { style: "bottts-neutral", seed: "friend" },
};
