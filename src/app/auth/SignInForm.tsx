import { Alert, Button, Link, Spinner } from "@heroui/react";
import { InformationCircleIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { GoogleG } from "./GoogleG";

export type SignInStatus =
  | { kind: "idle" }
  | { kind: "pending" }
  | { kind: "error"; reason: "popup-blocked" | "network" };

/** Which button the pointer or keyboard focus is on, for Eri's reactions. */
export type SignInAttention = "google" | "guest" | null;

const ERRORS = {
  "popup-blocked": {
    title: "Your browser blocked the Google window",
    description:
      "Allow pop-ups for this site (look for the icon in the address bar), then try again.",
  },
  network: {
    title: "Couldn't reach Google",
    description: "Check your internet connection, then try again.",
  },
} as const;

/**
 * The sign-in choices every direction shares (PRD 9.2): Google, or an
 * explicit guest choice, with the guest consequence always in view.
 * `google="guideline"` swaps our printed primary for a button that follows
 * Google's sign-in branding guidelines.
 */
export function SignInForm({
  status,
  google = "printed",
  onGoogle,
  onGuest,
  onAttention,
}: {
  status: SignInStatus;
  google?: "printed" | "guideline";
  onGoogle?: () => void;
  onGuest?: () => void;
  onAttention?: (target: SignInAttention) => void;
}) {
  const pending = status.kind === "pending";
  const error = status.kind === "error" ? ERRORS[status.reason] : null;
  const watch = (target: Exclude<SignInAttention, null>) => ({
    onHoverChange: (on: boolean) => onAttention?.(on ? target : null),
    onFocusChange: (on: boolean) => onAttention?.(on ? target : null),
  });
  return (
    <div className="si-form">
      {error ? (
        <Alert className="si-form__alert" status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{error.title}</Alert.Title>
            <Alert.Description>{error.description}</Alert.Description>
          </Alert.Content>
        </Alert>
      ) : null}
      <Button
        className={google === "guideline" ? "si-google" : undefined}
        fullWidth
        isPending={pending}
        onPress={onGoogle}
        size="lg"
        variant={google === "guideline" ? "outline" : "primary"}
        {...watch("google")}
      >
        {pending ? (
          <>
            <Spinner color="current" size="sm" />
            Waiting for Google…
          </>
        ) : (
          <>
            <GoogleG plate={google === "printed"} />
            {error ? "Try again with Google" : "Continue with Google"}
          </>
        )}
      </Button>
      {/* Always mounted, so screen readers announce the pending hint. */}
      <p aria-live="polite" className="si-form__pending">
        {pending ? "Can't see it? The Google window may be behind this one." : null}
      </p>
      <Button
        fullWidth
        isDisabled={pending}
        onPress={onGuest}
        size="lg"
        variant="secondary"
        {...watch("guest")}
      >
        Continue as guest
      </Button>
      <p className="si-form__guest">
        <HugeiconsIcon icon={InformationCircleIcon} size={18} strokeWidth={1.8} />
        <span>
          As a guest, your records stay in this browser only. Clearing its data erases them, but you
          can sign in later and keep them.
        </span>
      </p>
      <p className="si-form__legal">
        By continuing you agree to the <Link href="/terms">Terms</Link> and{" "}
        <Link href="/privacy">Privacy notice</Link>.
      </p>
    </div>
  );
}
