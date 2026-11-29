import { getFirestoreDb } from "~/lib/firebase";
import { ensureUserRecord } from "./user-record";

/**
 * Every subcollection a user's records live in (TECH-STACK 8): sessions and
 * the one-session slot, routines and the routine state, the activity log and
 * award records. There are no nested subcollections below these.
 */
export const USER_RECORD_COLLECTIONS = [
  "sessions",
  "sessionState",
  "routines",
  "activity",
  "awards",
  "routineState",
] as const;

/** Firestore's batch limit is 500; leave room for a retry's own writes. */
const DELETE_BATCH_SIZE = 450;

/**
 * Deletes every Firestore record for a user, then the user record itself
 * (PRD 9.2 and 9.15). The caller must still be signed in as that user: the
 * security rules only allow a subcollection delete while the account record
 * carries the `deletingAt` marker this function writes first.
 *
 * The marker is written before anything is removed, so a failed run can be
 * retried and the rules never open the log to a normal client. Deletes go in
 * batches of 450, so a long activity log doesn't hit Firestore's 500-write
 * batch limit. The user record goes last: once it is gone, the rules have no
 * marker to check and the remaining records could no longer be deleted.
 */
export async function deleteUserRecords(uid: string): Promise<void> {
  const [
    { collection, deleteDoc, doc, getDocs, limit, query, serverTimestamp, updateDoc, writeBatch },
    db,
  ] = await Promise.all([import("firebase/firestore"), getFirestoreDb()]);

  // A first sign-in whose record write failed still has a way to mark the
  // account: create the record it should have had, then mark it.
  await ensureUserRecord(uid);
  const user = doc(db, "users", uid);
  await updateDoc(user, { deletingAt: serverTimestamp() });

  for (const name of USER_RECORD_COLLECTIONS) {
    const records = collection(db, "users", uid, name);
    for (;;) {
      const page = await getDocs(query(records, limit(DELETE_BATCH_SIZE)));
      if (page.empty) break;
      const batch = writeBatch(db);
      for (const record of page.docs) batch.delete(record.ref);
      await batch.commit();
      if (page.size < DELETE_BATCH_SIZE) break;
    }
  }

  await deleteDoc(user);
}
