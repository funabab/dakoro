import { useState } from "react";
import {
  continueAsGuest as defaultContinueAsGuest,
  signInWithGoogle as defaultSignInWithGoogle,
} from "./actions";
import { describeSignInError } from "./errors";
import type { SignInStatus } from "./SignInForm";
import { SignInGlimpse } from "./SignInGlimpse";

export type { SignInStatus } from "./SignInForm";

export interface SignInScreenProps {
  signIn?: () => Promise<void>;
  continueAsGuest?: () => Promise<void>;
}

/**
 * Sign-in = sign-up (PRD 9.2, owner flow 2026-11-29): Google, or an explicit
 * guest choice. Nobody becomes a guest without pressing the guest button.
 * The approved design is direction C; tests inject the two actions, so this
 * component never loads Firebase.
 */
export function SignInScreen({
  signIn = defaultSignInWithGoogle,
  continueAsGuest = defaultContinueAsGuest,
}: SignInScreenProps = {}) {
  const [status, setStatus] = useState<SignInStatus>({ kind: "idle" });

  async function run(provider: "google" | "guest", action: () => Promise<void>) {
    setStatus({ kind: "pending", provider });
    try {
      await action();
      setStatus({ kind: "idle" });
    } catch (error) {
      const problem = describeSignInError(error);
      if (problem.kind === "quiet") {
        setStatus({ kind: "idle" });
        return;
      }
      // The sign-in screen never runs the account switch, so "after-delete"
      // can't reach it; it falls back to the retry message like anything else.
      const reason: "popup-blocked" | "network" | "unknown" =
        problem.kind === "blocked"
          ? "popup-blocked"
          : problem.kind === "network"
            ? "network"
            : "unknown";
      setStatus({ kind: "error", reason });
    }
  }

  return (
    <SignInGlimpse
      onGoogle={() => void run("google", signIn)}
      onGuest={() => void run("guest", continueAsGuest)}
      status={status}
    />
  );
}
