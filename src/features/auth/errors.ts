/**
 * What the sign-in screen should show after a failed attempt. "quiet" is for
 * the user closing the popup themselves: that isn't an error and gets no
 * message. Everything else gets a clear message and the buttons stay
 * available to retry. Kept free of Firebase imports so the screen and its
 * tests never load the SDK or the environment.
 *
 * "after-delete" is the account switch's sign-in step failing once the guest's
 * records are already gone (PRD 9.2): the message has to say so, because the
 * guest can't go back to the account they had. "delete-partial" is the record
 * deletion itself failing, where some data may already be gone.
 */
export type SignInProblem =
  | { kind: "quiet" }
  | {
      kind: "blocked" | "network" | "unknown" | "after-delete" | "delete-partial";
      message: string;
    };

/**
 * Tags the failure of the sign-in that follows the guest's deletion. It is a
 * Dakoro code, not a Firebase one, so the dialog can tell the person their
 * guest data is gone and only the retry is left.
 */
export const GUEST_SIGN_IN_AFTER_DELETE = "dakoro/guest-sign-in-after-delete";

/**
 * Tags a record deletion that failed part-way, so the dialog can warn that
 * some guest data may already be deleted before the retry finishes the job.
 */
export const GUEST_DELETE_PARTIAL = "dakoro/guest-delete-partial";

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

  // Checked before the quiet codes: once the guest's records are deleted,
  // silence would leave the person with nothing and no explanation.
  if (code === GUEST_SIGN_IN_AFTER_DELETE) {
    return {
      kind: "after-delete",
      message:
        "Your guest records are gone, but signing in to your Google account didn't finish. Try again; your Google account is untouched.",
    };
  }

  if (QUIET_CODES.has(code)) return { kind: "quiet" };

  if (code === GUEST_DELETE_PARTIAL) {
    return {
      kind: "delete-partial",
      message:
        "Some guest data may already be deleted. Try again to finish; your Google account is untouched.",
    };
  }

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
