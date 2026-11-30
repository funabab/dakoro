import type { DocumentData, DocumentSnapshot } from "firebase/firestore";
import { z } from "zod";
import { getFirestoreDb } from "~/lib/firebase";
import {
  isValidTimeZone,
  startOfNextDay,
  type ZoneChange,
  type ZoneTimeline,
  zoneHistoryFrom,
} from "~/lib/progress/dates";
import { type Settings, settingsFromRecord, settingsSchema } from "../settings/settings";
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

export type UserRecord = z.infer<typeof userRecordSchema> & {
  buddy?: BuddyProfile;
  /** The account's settings, with the default for anything not stored. */
  settings: Settings;
  /** Zones the recorded one replaced, oldest first (PRD 9.15). */
  zoneHistory: ZoneChange[];
  /** Server time of the last time zone change; null when it never changed. */
  timeZoneChangedAt: number | null;
};

/** The recorded zone with its history, as the progress engine reads it. */
export function zoneTimeline(record: Pick<UserRecord, "timeZone" | "zoneHistory">): ZoneTimeline {
  return { zone: record.timeZone, history: record.zoneHistory };
}

function timestampMillis(value: unknown): number | null {
  if (typeof value !== "object" || value === null) return null;
  const toMillis = (value as { toMillis?: unknown }).toMillis;
  return typeof toMillis === "function" ? (toMillis as () => number).call(value) : null;
}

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
  return recordFrom(snapshot.data());
}

/** The account record out of the document's data; null when it can't be read. */
function recordFrom(data: DocumentData): UserRecord | null {
  const parsed = userRecordSchema.safeParse(data);
  if (!parsed.success) {
    console.warn("Dakoro couldn't read the user record.", parsed.error);
    return null;
  }

  const record: UserRecord = {
    ...parsed.data,
    settings: settingsFromRecord(data.settings),
    zoneHistory: zoneHistoryFrom(data.zoneHistory),
    timeZoneChangedAt: timestampMillis(data.timeZoneChangedAt),
  };
  const buddy = buddyProfileSchema.safeParse(data.buddy);
  if (!buddy.success) {
    if (data.buddy !== undefined) {
      console.warn("Dakoro couldn't read Buddy's profile.", buddy.error);
    }
    return record;
  }
  return { ...record, buddy: buddy.data };
}

/**
 * Watches the account record, so a change made in another tab or on another
 * device (a new avatar, a setting) reaches every open tab without a reload
 * (review). `onRecord` gets each version the server has confirmed. Versions
 * that still hold this tab's own unconfirmed writes are skipped: the screen
 * that made them already shows them, and a queued second write must not be
 * undone on screen by the echo of the first.
 *
 * The listener is a nicety on top of `readUserRecord`: when it can't start
 * or it fails, the tab keeps what it loaded and nothing is shown.
 */
export function watchUserRecord(uid: string, onRecord: (record: UserRecord) => void): () => void {
  let stopped = false;
  let unsubscribe: (() => void) | null = null;
  void Promise.all([import("firebase/firestore"), getFirestoreDb()])
    .then(([{ doc, onSnapshot }, db]) => {
      if (stopped) return;
      unsubscribe = onSnapshot(
        doc(db, "users", uid),
        // Tabs share one local cache, so another tab's write first shows
        // here as pending too. Its confirmation changes no data, only the
        // metadata, and is delivered only when metadata changes are asked
        // for; without this the other tab's change would never be applied.
        { includeMetadataChanges: true },
        (snapshot) => {
          if (snapshot.metadata.hasPendingWrites || !snapshot.exists()) return;
          const record = recordFrom(snapshot.data());
          if (record) onRecord(record);
        },
        (error) => {
          console.warn("Dakoro stopped watching the account record.", error);
        },
      );
    })
    .catch((error: unknown) => {
      console.warn("Dakoro couldn't watch the account record.", error);
    });
  return () => {
    stopped = true;
    unsubscribe?.();
  };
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

/**
 * Saves the account's settings (PRD 9.15). The whole map is written each
 * time: it is small, and one write keeps two devices from leaving a mix of
 * each other's keys. The schema checks every value before it reaches the
 * rules, which repeat the same keys and ranges.
 *
 * `screenReader` is left out while it is the default: the key was added on
 * 2026-11-30, and an account that never skips Gemini Nano then writes the
 * same map as before, whichever version of the rules is deployed.
 */
export async function saveSettings(uid: string, settings: Settings): Promise<void> {
  const parsed = settingsSchema.parse(settings);
  const [{ doc, updateDoc }, db] = await Promise.all([
    import("firebase/firestore"),
    getFirestoreDb(),
  ]);
  const { screenReader, ...rest } = parsed;
  const stored = screenReader === "auto" ? rest : parsed;
  await updateDoc(doc(db, "users", uid), { settings: stored });
}

/** The rules refused the change: the interval since the last one hasn't passed. */
export class TimeZoneChangeTooSoonError extends Error {
  readonly code = "time-zone-too-soon";

  constructor() {
    super("The time zone was changed too recently to change it again.");
    this.name = "TimeZoneChangeTooSoonError";
  }
}

/**
 * How long before the old zone's midnight a change stops being offered. The
 * rules refuse a zone that would stop applying less than 15 minutes after
 * the server's now (they can't work out a zone's midnight, so that bound is
 * what keeps a hand-made write from applying a change almost at once). The
 * extra minute covers the gap between this device's trusted clock and the
 * server's.
 */
export const TIME_ZONE_CHANGE_MIDNIGHT_GAP_MS = 16 * 60_000;

/** The old zone's day is about to end: the change has to wait for midnight. */
export class TimeZoneChangeNearMidnightError extends Error {
  readonly code = "time-zone-near-midnight";

  constructor() {
    super("The day is about to end in the current time zone; change it after midnight.");
    this.name = "TimeZoneChangeNearMidnightError";
  }
}

/**
 * The instant a zone replaced at `now` stops applying: the start of tomorrow
 * there (PRD 9.15). Throws when that is too close for the rules to accept.
 */
export function oldZoneEnd(now: number, zone: string): number {
  const until = startOfNextDay(now, zone);
  if (until - now < TIME_ZONE_CHANGE_MIDNIGHT_GAP_MS) throw new TimeZoneChangeNearMidnightError();
  return until;
}

export interface TimeZoneChange {
  timeZone: string;
  zoneHistory: ZoneChange[];
}

/**
 * Changes the recorded time zone (PRD 9.15). The new zone applies from the
 * next day: the old zone is added to `zoneHistory` with the instant it stops
 * applying (the start of tomorrow in the old zone), so today finishes in the
 * old zone and no past day is ever recalculated. `timeZoneChangedAt` is the
 * server's time, and the rules allow a change only once the change interval
 * has passed since it (TECH-STACK 8.1).
 *
 * `now` must be the trusted clock. The transaction reads the record first,
 * so two devices changing at once can't both add a history entry. In the
 * last minutes before the old zone's midnight the change is not made at all
 * (`TimeZoneChangeNearMidnightError`): the rules would refuse it.
 */
export async function changeTimeZone(
  uid: string,
  timeZone: string,
  now: number,
): Promise<TimeZoneChange> {
  if (!isValidTimeZone(timeZone)) throw new Error(`Unknown time zone: ${timeZone}`);
  const [{ doc, runTransaction, serverTimestamp }, db] = await Promise.all([
    import("firebase/firestore"),
    getFirestoreDb(),
  ]);
  const user = doc(db, "users", uid);
  try {
    return await runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(user);
      if (!snapshot.exists()) throw new Error("The account record is missing.");
      const data = snapshot.data();
      const previous = typeof data.timeZone === "string" ? data.timeZone : "UTC";
      const history = Array.isArray(data.zoneHistory) ? (data.zoneHistory as ZoneChange[]) : [];
      if (previous === timeZone) return { timeZone, zoneHistory: zoneHistoryFrom(history) };
      const zoneHistory = [...history, { zone: previous, until: oldZoneEnd(now, previous) }];
      transaction.update(user, {
        timeZone,
        timeZoneChangedAt: serverTimestamp(),
        zoneHistory,
      });
      return { timeZone, zoneHistory: zoneHistoryFrom(zoneHistory) };
    });
  } catch (error) {
    if (error instanceof TimeZoneChangeNearMidnightError) throw error;
    if (
      typeof error === "object" &&
      error !== null &&
      (error as { code?: unknown }).code === "permission-denied"
    ) {
      throw new TimeZoneChangeTooSoonError();
    }
    throw error;
  }
}
