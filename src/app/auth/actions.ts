import { GoogleAuthProvider, signInAnonymously, signInWithPopup, signOut } from "firebase/auth";
import { getFirebase } from "~/lib/firebase";

/**
 * Google sign-in, and the only sign-up path: there are no passwords
 * (PRD 9.2). Uses the popup flow so the app stays on the same tab.
 */
export async function signInWithGoogle(): Promise<void> {
  const { auth } = getFirebase();
  await signInWithPopup(auth, new GoogleAuthProvider());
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
 */
export async function signOutAccount(): Promise<void> {
  await signOut(getFirebase().auth);
}
