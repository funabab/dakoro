/**
 * What the sign-in screen should show after a failed attempt. "quiet" is for
 * the user closing the popup themselves: that isn't an error and gets no
 * message. Everything else gets a clear message and the buttons stay
 * available to retry. Kept free of Firebase imports so the screen and its
 * tests never load the SDK or the environment.
 */
export type SignInProblem =
  | { kind: "quiet" }
  | { kind: "blocked" | "network" | "unknown"; message: string };

const QUIET_CODES = new Set([
  "auth/popup-closed-by-user",
  "auth/cancelled-popup-request",
  "auth/user-cancelled",
]);

/** The Firebase error code, or "" when the value isn't a tagged error. */
export function authErrorCode(error: unknown): string {
  return typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
}

/** Maps a Firebase Auth failure onto the message the screen shows. Pure. */
export function describeSignInError(error: unknown): SignInProblem {
  const code = authErrorCode(error);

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
