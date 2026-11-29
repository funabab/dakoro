import type { DocumentData, DocumentSnapshot } from "firebase/firestore";
import { z } from "zod";
import { getFirestoreDb } from "~/lib/firebase";
import { type BuddyProfile, buddyProfileSchema } from "./buddy-profile";

/**
 * The name Buddy calls the user by, and Buddy's look, stored on `users/{uid}`
 * (PRD 9.1 step 5). The schema and its limits live in `buddy-profile.ts`, which
 * stays free of Firebase; this module only reads and writes them.
 */
export { type BuddyProfile, buddyProfileSchema } from "./buddy-profile";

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
 * Whether a failed account read may fall back to the persistent cache. Only a
 * network or timeout failure means the server couldn't answer: the account's
 * own cached copy is then the best available. `permission-denied` (or any
 * other code) is the server's answer and must reach the caller, so a signed-in
 * user can't read a record their rules deny by falling back to stale data.
 */
function canFallBackToCache(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("code" in error)) return false;
  return error.code === "unavailable" || error.code === "deadline-exceeded";
}

/**
 * Reads the account record the gate needs for the Buddy step. A missing or
 * unreadable record returns null, which means the account has no Buddy fields
 * yet. A bad Buddy profile only drops the profile: the rest of the record is
 * still usable, so the user lands on Buddy setup instead of the error screen.
 *
 * A network or timeout failure falls back to the persistent cache, so a
 * returning account still reaches the dashboard offline (PRD 9.18). Only a
 * read that has no cached copy either throws, and the gate offers a retry.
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
    if (!canFallBackToCache(error)) throw error;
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

/**
 * Stores Buddy's profile on the account, so Buddy setup never returns on this
 * device or another one (PRD 9.1 step 5). The schema trims and caps the text
 * before it reaches `firestore.rules`; the rules check the same limits and
 * require `createdAt` and the time zone to stay as they were, which an update
 * of `buddy` alone leaves untouched.
 */
export async function saveBuddyProfile(uid: string, profile: BuddyProfile): Promise<void> {
  const parsed = buddyProfileSchema.parse(profile);
  const [{ doc, updateDoc }, db] = await Promise.all([
    import("firebase/firestore"),
    getFirestoreDb(),
  ]);
  await updateDoc(doc(db, "users", uid), { buddy: parsed });
}
