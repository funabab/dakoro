import { z } from "zod";
import { getFirestoreDb } from "~/lib/firebase";

/**
 * The name Buddy calls the user by, and Buddy's look, stored on `users/{uid}`
 * (PRD 9.1 step 5). Buddy itself is always called Buddy. The approved Buddy
 * setup writes these fields, so an account that has them has already been
 * through the step on any device.
 */
export const buddyProfileSchema = z.object({
  userName: z.string().trim().min(1),
  avatar: z.object({
    style: z.string().trim().min(1),
    seed: z.string().trim().min(1),
  }),
});

export type BuddyProfile = z.infer<typeof buddyProfileSchema>;

/**
 * The shape of `users/{uid}` as far as the app reads it today. `createdAt` is
 * Firestore's server timestamp and the rules make it immutable; nothing reads
 * it here.
 */
export const userRecordSchema = z.object({
  timeZone: z.string().trim().min(1),
  createdAt: z.unknown(),
  buddy: buddyProfileSchema.optional(),
});

export type UserRecord = z.infer<typeof userRecordSchema>;

/**
 * The device's IANA time zone (PRD 9.2, TECH-STACK 8.1). Intl returns an empty
 * string in some embedded browsers, so fall back to UTC rather than store "".
 */
export function detectTimeZone(): string {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return zone.trim() === "" ? "UTC" : zone;
  } catch {
    return "UTC";
  }
}

/**
 * Creates `users/{uid}` on the first sign-in, guest or Google, and never again:
 * the transaction reads before it writes, so two tabs racing still produce one
 * record. `createdAt` is a server timestamp so the rules can require
 * `request.time` (TECH-STACK 8.1).
 *
 * Time zone changes and the rest of the account settings are later work; this
 * record only records the zone at first sign-in, as PRD 9.2 requires.
 */
export async function ensureUserRecord(uid: string, timeZone = detectTimeZone()): Promise<void> {
  const [{ doc, runTransaction, serverTimestamp }, db] = await Promise.all([
    import("firebase/firestore"),
    getFirestoreDb(),
  ]);
  const user = doc(db, "users", uid);

  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(user);
    if (snapshot.exists()) return;
    transaction.set(user, { timeZone, createdAt: serverTimestamp() });
  });
}

/**
 * Reads the account record the gate needs for the Buddy step. A missing or
 * unreadable record returns null, which means the account has no Buddy fields
 * yet; only a failed read throws, and the gate offers a retry.
 */
export async function readUserRecord(uid: string): Promise<UserRecord | null> {
  const [{ doc, getDoc }, db] = await Promise.all([import("firebase/firestore"), getFirestoreDb()]);
  const snapshot = await getDoc(doc(db, "users", uid));
  if (!snapshot.exists()) return null;

  const parsed = userRecordSchema.safeParse(snapshot.data());
  if (!parsed.success) {
    console.warn("Dakoro couldn't read the user record.", parsed.error);
    return null;
  }
  return parsed.data;
}
