import { clearFirestoreAccountCache, getFirebase } from "~/lib/firebase";
import { deleteUserRecords } from "./delete-user-data";
import { authErrorCode } from "./errors";

/**
 * Deleting the account and its data (PRD 9.15): every Firestore record for
 * the user, then the Firebase Auth user, then back to the sign-in screen.
 * There is no backend, so the browser does all of it (PRD 10).
 *
 * The order is chosen so a failure never strands anyone:
 *
 * 1. **A recent sign-in first.** Firebase only deletes an Auth user who
 *    signed in a few minutes ago. A Google user whose sign-in is older is
 *    asked to confirm with Google before anything is removed, while the
 *    click that opened the dialog can still open a popup. Cancelling it
 *    leaves the account exactly as it was.
 * 2. **The records.** `deleteUserRecords` stamps the deletion marker and
 *    removes everything; it is idempotent, so a retry finishes the job.
 * 3. **The Auth user.** If Firebase still asks for a recent sign-in, a Google
 *    user confirms once more and the delete is retried.
 *
 * A guest can't re-authenticate. When Firebase refuses to delete a guest's
 * Auth user, the guest is signed out instead: the anonymous user has no
 * records left and can read nothing, and Firebase's automatic clean-up of
 * anonymous accounts removes it (TECH-STACK 6).
 */

/** Where a deletion stopped, so the dialog can say what is and isn't gone. */
export type DeleteAccountStage = "confirm" | "records" | "account";

export class DeleteAccountError extends Error {
  readonly stage: DeleteAccountStage;

  constructor(stage: DeleteAccountStage, cause: unknown) {
    super(`Deleting the account stopped at: ${stage}.`, { cause });
    this.name = "DeleteAccountError";
    this.stage = stage;
  }
}

/** Firebase's own limit is about five minutes; stay well inside it. */
const RECENT_SIGN_IN_MS = 4 * 60_000;

export interface DeleteAccountUser {
  uid: string;
  isAnonymous: boolean;
  /** When the user last signed in, by the Auth server; null when unknown. */
  lastSignInAt: number | null;
}

export interface DeleteAccountDeps {
  currentUser: () => DeleteAccountUser | null;
  /** Asks Google to confirm the signed-in user, in a popup. */
  reauthenticate: () => Promise<void>;
  deleteRecords: (uid: string) => Promise<void>;
  deleteAuthUser: () => Promise<void>;
  signOut: () => Promise<void>;
  clearCache: () => Promise<void>;
  now: () => number;
}

function isRecentLoginError(error: unknown): boolean {
  return authErrorCode(error) === "auth/requires-recent-login";
}

/**
 * Runs the deletion. Resolves once the account is gone and the browser is
 * signed out; rejects with a `DeleteAccountError` naming the step that
 * failed. Calling it again is always safe.
 */
export async function deleteAccount(deps: DeleteAccountDeps): Promise<void> {
  const user = deps.currentUser();
  if (!user) return;

  const stale = user.lastSignInAt === null || deps.now() - user.lastSignInAt > RECENT_SIGN_IN_MS;
  if (!user.isAnonymous && stale) {
    try {
      await deps.reauthenticate();
    } catch (error) {
      throw new DeleteAccountError("confirm", error);
    }
  }

  try {
    await deps.deleteRecords(user.uid);
  } catch (error) {
    throw new DeleteAccountError("records", error);
  }

  try {
    await deps.deleteAuthUser();
  } catch (error) {
    if (!isRecentLoginError(error)) throw new DeleteAccountError("account", error);
    if (user.isAnonymous) {
      // Nothing can re-authenticate a guest; with its records gone, signing
      // out is all that is left to do here.
      await deps.signOut().catch((cause: unknown) => {
        throw new DeleteAccountError("account", cause);
      });
    } else {
      try {
        await deps.reauthenticate();
        await deps.deleteAuthUser();
      } catch (cause) {
        throw new DeleteAccountError("account", cause);
      }
    }
  }

  // The next person on this computer must not find the account's records.
  await deps.clearCache().catch((error: unknown) => {
    console.error("Dakoro couldn't clear the deleted account's cache.", error);
  });
}

/** What the confirmation dialog says when a deletion stops (PRD 9.15). */
export function describeDeleteError(error: unknown, guest: boolean): string {
  const stage = error instanceof DeleteAccountError ? error.stage : "records";
  const cause = error instanceof DeleteAccountError ? error.cause : error;
  const offline = authErrorCode(cause) === "auth/network-request-failed";
  if (stage === "confirm") {
    return authErrorCode(cause) === "auth/popup-blocked"
      ? "Your browser blocked Google's window. Allow pop-ups for Dakoro, then try again. Nothing was deleted."
      : "Google didn't confirm it's you, so nothing was deleted. Try again when you're ready.";
  }
  if (stage === "records") {
    return offline
      ? "Dakoro couldn't reach the server. Some of your data may already be deleted, and it can't be brought back. Check your connection and try again to delete the rest."
      : "Deleting stopped part-way. Some of your data is already deleted and can't be brought back. Try again to delete the rest.";
  }
  return guest
    ? "Your data is deleted, but Dakoro couldn't finish signing you out. Try again."
    : "Your data is deleted, but your sign-in with Dakoro is still there. Try again to remove it; Google will ask you to confirm.";
}

/** The real thing: Firebase Auth, Firestore and the trusted order above. */
export async function deleteMyAccount(): Promise<void> {
  const { auth } = getFirebase();
  const { deleteUser, GoogleAuthProvider, reauthenticateWithPopup, signOut } = await import(
    "firebase/auth"
  );
  await deleteAccount({
    currentUser() {
      const user = auth.currentUser;
      if (!user) return null;
      const last = user.metadata.lastSignInTime ? Date.parse(user.metadata.lastSignInTime) : NaN;
      return {
        uid: user.uid,
        isAnonymous: user.isAnonymous,
        lastSignInAt: Number.isFinite(last) ? last : null,
      };
    },
    async reauthenticate() {
      const user = auth.currentUser;
      if (!user) throw new Error("Nobody is signed in.");
      await reauthenticateWithPopup(user, new GoogleAuthProvider());
    },
    deleteRecords: deleteUserRecords,
    async deleteAuthUser() {
      const user = auth.currentUser;
      if (user) await deleteUser(user);
    },
    signOut: () => signOut(auth),
    clearCache: clearFirestoreAccountCache,
    now: () => Date.now(),
  });
}
