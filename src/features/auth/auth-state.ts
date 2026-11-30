/**
 * The auth states the gate understands. Kept free of Firebase imports so the
 * gate and its tests never initialise the SDK.
 */
export type AuthState = "loading" | "signed-out" | "guest" | "google";

export interface SessionUser {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoUrl: string | null;
}

/**
 * Maps a Firebase user onto the two signed-in states. Google is the only
 * provider (PRD 9.2), so anything that isn't anonymous is treated as Google.
 */
export function authStateForUser(
  user: { isAnonymous: boolean } | null | undefined,
): Exclude<AuthState, "loading"> {
  if (!user) return "signed-out";
  return user.isAnonymous ? "guest" : "google";
}
