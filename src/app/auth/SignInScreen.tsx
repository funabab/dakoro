import { Alert, Button } from "@heroui/react";
import { useState } from "react";
import {
  continueAsGuest as defaultContinueAsGuest,
  signInWithGoogle as defaultSignInWithGoogle,
} from "./actions";
import { describeSignInError } from "./errors";

type Pending = "google" | "guest" | null;

export interface SignInScreenProps {
  signIn?: () => Promise<void>;
  continueAsGuest?: () => Promise<void>;
}

/**
 * Sign-in and sign-up are the same screen and the same Google button
 * (PRD 9.2). Guest is an explicit click, and the caveat says in plain words
 * what a guest account is so nobody becomes one by accident.
 *
 * The visual design is still being reviewed; this is the functional, plain
 * version. Tests inject the two actions.
 */
export function SignInScreen({
  signIn = defaultSignInWithGoogle,
  continueAsGuest = defaultContinueAsGuest,
}: SignInScreenProps = {}) {
  const [pending, setPending] = useState<Pending>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function run(kind: Exclude<Pending, null>, action: () => Promise<void>) {
    setPending(kind);
    setProblem(null);
    try {
      await action();
    } catch (error) {
      const described = describeSignInError(error);
      if (described.kind !== "quiet") setProblem(described.message);
    } finally {
      setPending(null);
    }
  }

  const busy = pending !== null;

  return (
    <section aria-labelledby="sign-in-title" className="app-screen app-screen--narrow">
      <div className="grid gap-3">
        <h1 className="font-display text-h1 font-bold" id="sign-in-title" tabIndex={-1}>
          Welcome to Dakoro
        </h1>
        <p className="text-body-l text-muted">
          Sign in to keep your sessions, routines and awards. Signing in and creating an account are
          the same thing.
        </p>
      </div>

      {problem ? (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Sign-in didn&apos;t finish</Alert.Title>
            <Alert.Description>{problem}</Alert.Description>
          </Alert.Content>
        </Alert>
      ) : null}

      <div className="app-actions">
        <Button
          isDisabled={busy}
          isPending={pending === "google"}
          onPress={() => void run("google", signIn)}
          variant="primary"
        >
          Continue with Google
        </Button>
        <Button
          isDisabled={busy}
          isPending={pending === "guest"}
          onPress={() => void run("guest", continueAsGuest)}
          variant="secondary"
        >
          Continue as guest
        </Button>
      </div>

      <p className="text-small text-muted">
        A guest account lives only in this browser. Clearing the browser&apos;s data loses it for
        good, and it can&apos;t follow you to another device.
      </p>
    </section>
  );
}
