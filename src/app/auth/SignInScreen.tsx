import type { SignInStatus } from "./SignInForm";
import { SignInGlimpse } from "./SignInGlimpse";

export type { SignInStatus } from "./SignInForm";

/**
 * Sign-in = sign-up (PRD 9.2, owner flow 2026-11-29): Google, or an
 * explicit guest choice. Nobody becomes a guest without pressing the
 * guest button.
 */
export function SignInScreen(props: {
  status: SignInStatus;
  onGoogle?: () => void;
  onGuest?: () => void;
}) {
  return <SignInGlimpse {...props} />;
}
