import { z } from "zod";

/**
 * The name Buddy calls the user by, and Buddy's look, stored on `users/{uid}`
 * (PRD 9.1 step 5), so a returning account skips Buddy setup on a new device.
 * Buddy itself is always called Buddy. This module stays free of Firebase so
 * screens and their tests can read the schema and the defaults without
 * loading the SDK.
 *
 * The avatar is either Eri, the mascot and the default, or a DiceBear
 * character. Both arms are strict: an avatar with fields from the other arm,
 * or any extra key, is rejected, and the rules enforce the same shape.
 *
 * The text limits match `isProfileText` in `firestore.rules`: text is
 * trimmed, non-empty and capped. Firestore's string `size()` counts UTF-16
 * code units (JS string length), while Zod 4's `.max()` counts code points,
 * so the cap is a `.length` refine: a rules test pins 20 emoji at the 40 cap,
 * and 21 is rejected on both sides. `.trim()` runs before the check, and the
 * app writes the trimmed value, so surrounding spaces never reach the rules'
 * own limit.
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

/** Eri, Dakoro's mascot: Buddy's default look (owner decision, 2026-11-29). */
export const ERI_AVATAR = { kind: "eri" } as const;

export const buddyAvatarSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("eri") }),
  z.strictObject({
    kind: z.literal("dicebear"),
    style: profileText(BUDDY_AVATAR_TEXT_MAX),
    seed: profileText(BUDDY_AVATAR_TEXT_MAX),
  }),
]);

export type BuddyAvatarProfile = z.infer<typeof buddyAvatarSchema>;

export const buddyProfileSchema = z.strictObject({
  userName: profileText(BUDDY_USER_NAME_MAX),
  avatar: buddyAvatarSchema,
});

export type BuddyProfile = z.infer<typeof buddyProfileSchema>;

/**
 * What Skip writes on the Buddy setup step (PRD 9.1: everything has a default,
 * so Skip is always available). The default name is "Friend" ("Hello,
 * Friend"); the look is Eri, the mascot, which the user can replace with a
 * DiceBear character later.
 */
export const DEFAULT_BUDDY_PROFILE: BuddyProfile = {
  userName: "Friend",
  avatar: ERI_AVATAR,
};
