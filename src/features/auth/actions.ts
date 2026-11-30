import {
  type AuthCredential,
  type AuthError,
  GoogleAuthProvider,
  linkWithPopup,
  signInAnonymously,
  signInWithCredential,
  signInWithPopup,
  signOut,
} from "firebase/auth";
import { clearFirestoreAccountCache, getFirebase } from "~/lib/firebase";
import { deleteUserRecords } from "./delete-user-data";
import { authErrorCode, GUEST_DELETE_PARTIAL, GUEST_SIGN_IN_AFTER_DELETE } from "./errors";
import { reloadApp } from "./reload";

/**
 * Google sign-in, and the only sign-up path: there are no passwords
 * (PRD 9.2). Uses the popup flow so the app stays on the same tab.
 */
export async function signInWithGoogle(): Promise<void> {
  const { auth } = getFirebase();
  await signInWithPopup(auth, new GoogleAuthProvider());
}

/**
 * What a guest's attempt to sign in with Google did. `linked` means the
 * Google credential joined the anonymous user, so its uid and every record
 * stay. `existing-account` means Google already had a Dakoro account: the
 * caller must warn before anything is deleted (PRD 9.2).
 */
export type GuestUpgrade =
  | { kind: "linked" }
  | { kind: "existing-account"; credential: AuthCredential; email: string | null };

/** Firebase's two codes for "this Google account already exists". */
function existingAccountError(error: unknown): boolean {
  const code = authErrorCode(error);
  return code === "auth/credential-already-in-use" || code === "auth/email-already-in-use";
}

/** The Google address the Auth server reported with the conflict, if any. */
function emailFromError(error: unknown): string | null {
  if (typeof error !== "object" || error === null || !("customData" in error)) return null;
  const custom = (
    error as { customData?: { email?: unknown; _tokenResponse?: { email?: unknown } } }
  ).customData;
  const email = custom?.email ?? custom?._tokenResponse?.email;
  return typeof email === "string" && email.trim() !== "" ? email : null;
}

/**
 * Upgrades a guest by linking the Google credential to the anonymous user
 * (PRD 9.2). The uid doesn't change, so sessions, routines, awards and the
 * recorded time zone all stay. The page reloads afterwards so the account's
 * settings apply from the start.
 *
 * A Google account that already exists is not an error the screen can fix:
 * its credential comes back so the caller can warn first and then switch
 * accounts. Popup, blocked and network failures are rethrown for the caller
 * to describe exactly as the sign-in screen does.
 */
export async function upgradeGuestToGoogle(): Promise<GuestUpgrade> {
  const { auth } = getFirebase();
  const guest = auth.currentUser;
  if (!guest?.isAnonymous) {
    throw new Error("Only a guest can be upgraded.");
  }

  try {
    await linkWithPopup(guest, new GoogleAuthProvider());
  } catch (error) {
    if (existingAccountError(error)) {
      const credential = GoogleAuthProvider.credentialFromError(error as AuthError);
      if (credential) {
        return { kind: "existing-account", credential, email: emailFromError(error) };
      }
    }
    throw error;
  }

  reloadApp();
  return { kind: "linked" };
}

/**
 * Switches a guest to a Google account that already exists (PRD 9.2).
 *
 * The guest's records are deleted while the guest is still signed in, because
 * the security rules allow those deletes only then and only with the account's
 * deletion marker (TECH-STACK 6). Then the credential signs in, which replaces
 * the anonymous session, and the page reloads. Nothing after the deletion is
 * allowed to fail the switch permanently: a sign-in failure leaves the guest
 * signed in with no records and reports a tagged error, so the dialog can say
 * the data is gone and offer the retry that is all that is left.
 *
 * The anonymous Auth user is deliberately not deleted. `deleteUser()` is a
 * sensitive operation that fails with `auth/requires-recent-login` once the
 * anonymous sign-in is older than a few minutes, and an anonymous user cannot
 * reauthenticate. Calling it after the records were gone would strand the
 * person with no data and no way to reach the account. An orphaned anonymous
 * user with no records can't read anything; Firebase's automatic clean-up of
 * anonymous accounts is enabled (owner's decision, 2026-11-30), so there is
 * no admin job to remove it (TECH-STACK 6).
 *
 * If the switch is retried, the deletion is idempotent: the marker is stamped
 * again and the remaining records, if any, are deleted before the credential
 * signs in. The existing account's own time zone and records are untouched.
 */
export async function switchToExistingAccount(credential: AuthCredential): Promise<void> {
  const { auth } = getFirebase();
  const guest = auth.currentUser;

  if (guest?.isAnonymous) {
    try {
      await deleteUserRecords(guest.uid);
    } catch (error) {
      throw new GuestDeletePartway(error);
    }
    try {
      await clearFirestoreAccountCache();
    } catch (error) {
      // The account switch must not be blocked by a cache that won't clear;
      // the guest's records are already gone from the server.
      console.error("Dakoro couldn't clear the guest's cache.", error);
    }
  }

  try {
    await signInWithCredential(auth, credential);
  } catch (error) {
    if (guest?.isAnonymous) throw new GuestSignInAfterDelete(error);
    throw error;
  }
  reloadApp();
}

/**
 * The record deletion failed after it began. The marker may already be
 * stamped and some records gone, so the dialog says so and offers the retry
 * that finishes the idempotent deletion; nothing has switched accounts.
 */
class GuestDeletePartway extends Error {
  readonly code = GUEST_DELETE_PARTIAL;

  constructor(cause: unknown) {
    super("The guest's records weren't all deleted.", { cause });
    this.name = "GuestDeletePartway";
  }
}

/**
 * The sign-in step failed after the guest's records were deleted. The cause is
 * kept for the console; the code is what the dialog reads so it can tell the
 * person the data is gone and a retry is safe.
 */
class GuestSignInAfterDelete extends Error {
  readonly code = GUEST_SIGN_IN_AFTER_DELETE;

  constructor(cause: unknown) {
    super("The guest's records were deleted, but the account switch didn't finish.", {
      cause,
    });
    this.name = "GuestSignInAfterDelete";
  }
}

/**
 * The explicit guest choice. Nothing else in the app may call this:
 * the brief forbids creating an anonymous user without the guest click.
 */
export async function continueAsGuest(): Promise<void> {
  await signInAnonymously(getFirebase().auth);
}

/**
 * Sign-out is offered to Google users only. A guest has no sign-out, because
 * it would cut them off from their records for good (PRD 9.2).
 *
 * Once signed out, the account's Firestore cache is terminated and cleared, so
 * a shared computer keeps none of its records (TECH-STACK 6). The next sign-in
 * initialises a fresh client. A failed clear is logged, never fatal: the user
 * is already signed out.
 */
export async function signOutAccount(): Promise<void> {
  await signOut(getFirebase().auth);
  try {
    await clearFirestoreAccountCache();
  } catch (error) {
    console.error("Dakoro couldn't clear the account cache.", error);
  }
}
