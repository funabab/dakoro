import type { DocumentData, DocumentSnapshot } from "firebase/firestore";
import { z } from "zod";
import { getFirestoreDb } from "~/lib/firebase";

/**
 * The name Buddy calls the user by, and Buddy's look, stored on `users/{uid}`
 * (PRD 9.1 step 5). Buddy itself is always called Buddy. The approved Buddy
 * setup writes these fields, so an account that has them has already been
 * through the step on any device.
 *
 * Limits match `isValidBuddy` in `firestore.rules`: a value is trimmed,
 * non-empty and capped, so a record the rules accept also parses here.
 */
export const buddyProfileSchema = z.object({
  userName: z.string().trim().min(1).max(40),
  avatar: z.object({
    style: z.string().trim().min(1).max(64),
    seed: z.string().trim().min(1).max(64),
  }),
});

export type BuddyProfile = z.infer<typeof buddyProfileSchema>;

/**
 * The shape of `users/{uid}` as far as the app reads it today. `createdAt` is
 * Firestore's server timestamp and the rules make it immutable; nothing reads
 * it here. `buddy` is parsed separately so a bad profile only means Buddy
 * setup again, never an unreadable account.
 */
export const userRecordSchema = z.object({
  timeZone: z.string().trim().min(1),
  createdAt: z.unknown(),
});

export type UserRecord = z.infer<typeof userRecordSchema> & { buddy?: BuddyProfile };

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
 * yet. A bad Buddy profile only drops the profile: the rest of the record is
 * still usable, so the user lands on Buddy setup instead of the error screen.
 *
 * A failed network read falls back to the persistent cache, so a returning
 * account still reaches the dashboard offline (PRD 9.18). Only a read that has
 * no cached copy either throws, and the gate offers a retry.
 */
export async function readUserRecord(uid: string): Promise<UserRecord | null> {
  const [{ doc, getDoc, getDocFromCache }, db] = await Promise.all([
    import("firebase/firestore"),
    getFirestoreDb(),
  ]);
  const user = doc(db, "users", uid);

  let snapshot: DocumentSnapshot<DocumentData, DocumentData>;
  try {
    snapshot = await getDoc(user);
  } catch (error) {
    const cached = await getDocFromCache(user).catch(() => null);
    if (!cached) throw error;
    snapshot = cached;
  }
  if (!snapshot.exists()) return null;

  const data = snapshot.data();
  const parsed = userRecordSchema.safeParse(data);
  if (!parsed.success) {
    console.warn("Dakoro couldn't read the user record.", parsed.error);
    return null;
  }

  const buddy = buddyProfileSchema.safeParse(data.buddy);
  if (!buddy.success) {
    if (data.buddy !== undefined) {
      console.warn("Dakoro couldn't read Buddy's profile.", buddy.error);
    }
    return parsed.data;
  }
  return { ...parsed.data, buddy: buddy.data };
}
