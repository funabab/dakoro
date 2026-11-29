import { doc, runTransaction, serverTimestamp } from "firebase/firestore";
import { getFirebase } from "~/lib/firebase";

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
  const { db } = getFirebase();
  const user = doc(db, "users", uid);

  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(user);
    if (snapshot.exists()) return;
    transaction.set(user, { timeZone, createdAt: serverTimestamp() });
  });
}
