import { GoogleAuthProvider, signInAnonymously, signInWithPopup, signOut } from "firebase/auth";
import { getFirebase } from "~/lib/firebase";

/**
 * What the sign-in screen should show after a failed attempt. "quiet" is for
 * the user closing the popup themselves: that isn't an error and gets no
 * message (brief, auth item). Everything else gets a clear message and the
 * buttons stay available to retry.
 */
export type SignInProblem =
  | { kind: "quiet" }
  | { kind: "blocked" | "network" | "unknown"; message: string };

const QUIET_CODES = new Set([
  "auth/popup-closed-by-user",
  "auth/cancelled-popup-request",
  "auth/user-cancelled",
]);

/** Maps a Firebase Auth failure onto the message the screen shows. Pure. */
export function describeSignInError(error: unknown): SignInProblem {
  const code =
    typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";

  if (QUIET_CODES.has(code)) return { kind: "quiet" };

  if (code === "auth/popup-blocked") {
    return {
      kind: "blocked",
      message: "Your browser blocked the sign-in window. Allow pop-ups for Dakoro, then try again.",
    };
  }

  if (code === "auth/network-request-failed") {
    return {
      kind: "network",
      message: "Dakoro couldn't reach Google. Check your connection, then try again.",
    };
  }

  return {
    kind: "unknown",
    message: "Sign-in didn't finish. Please try again.",
  };
}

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
