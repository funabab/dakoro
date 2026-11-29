import type { SignInStatus } from "./SignInForm";
import { SignInGlimpse } from "./SignInGlimpse";
import { SignInSeat } from "./SignInSeat";
import { SignInWorld } from "./SignInWorld";

export type { SignInStatus } from "./SignInForm";

/** The three sign-in directions on offer (design slice, round 2). */
export type SignInDirection = "a" | "b" | "c";

/**
 * Sign-in = sign-up (PRD 9.2, owner flow 2026-11-29): Google, or an
 * explicit guest choice. Nobody becomes a guest without pressing the
 * guest button.
 */
export function SignInScreen({
  status,
  direction = "a",
  onGoogle,
  onGuest,
}: {
  status: SignInStatus;
  direction?: SignInDirection;
  onGoogle?: () => void;
  onGuest?: () => void;
}) {
  const props = { status, onGoogle, onGuest };
  if (direction === "b") return <SignInSeat {...props} />;
  if (direction === "c") return <SignInGlimpse {...props} />;
  return <SignInWorld {...props} />;
}
