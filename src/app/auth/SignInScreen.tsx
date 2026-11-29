import { Alert, Button, Link, Separator, Spinner } from "@heroui/react";
import { InformationCircleIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { SECTION_ART } from "../../landing/section-art";
import { Eri } from "../Eri";
import { OnboardingFrame } from "../onboarding/OnboardingFrame";

export type SignInStatus =
  | { kind: "idle" }
  | { kind: "pending" }
  | { kind: "error"; reason: "popup-blocked" | "network" };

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

const BUBBLE = {
  idle: "Hi, I'm Eri. I'll walk you through setup.",
  pending: "Finish up in the Google window.",
  error: "Hmm. Let's give that another go.",
} as const;

/**
 * Sign-in = sign-up (PRD 9.2, owner flow 2026-11-29): Google, or an
 * explicit guest choice. Nobody becomes a guest without pressing the
 * guest button.
 */
export function SignInScreen({
  status,
  onGoogle,
  onGuest,
}: {
  status: SignInStatus;
  onGoogle?: () => void;
  onGuest?: () => void;
}) {
  const pending = status.kind === "pending";
  const error = status.kind === "error" ? ERRORS[status.reason] : null;
  return (
    <OnboardingFrame>
      <section aria-labelledby="sign-in-title" className="sign-in">
        <div className="sign-in__copy" data-enter>
          <p className="app-eyebrow">welcome in</p>
          <h1 className="sign-in__title" id="sign-in-title">
            Pull up a chair.
          </h1>
          <p className="app-lead">
            Sign in to keep your sessions, streaks and routines, on any computer you use.
          </p>

          <div className="sign-in__actions">
            {error ? (
              <Alert className="sign-in__alert" status="danger">
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Title>{error.title}</Alert.Title>
                  <Alert.Description>{error.description}</Alert.Description>
                </Alert.Content>
              </Alert>
            ) : null}
            <Button fullWidth isPending={pending} onPress={onGoogle} size="lg" variant="primary">
              {pending ? (
                <>
                  <Spinner color="current" size="sm" />
                  Waiting for Google…
                </>
              ) : (
                <>
                  <GoogleMark />
                  {error ? "Try again with Google" : "Continue with Google"}
                </>
              )}
            </Button>
            {pending ? (
              <p aria-live="polite" className="app-note">
                Can't see it? The Google window may be behind this one.
              </p>
            ) : null}
            <div aria-hidden="true" className="sign-in__or">
              <Separator />
              <span>or</span>
              <Separator />
            </div>
            <Button fullWidth isDisabled={pending} onPress={onGuest} size="lg" variant="secondary">
              Continue as guest
            </Button>
            <p className="sign-in__guest-note">
              <HugeiconsIcon
                className="sign-in__guest-icon"
                icon={InformationCircleIcon}
                size={18}
                strokeWidth={1.8}
              />
              <span>
                As a guest, your records stay in this browser only. Clearing its data erases them,
                but you can sign in later and keep them.
              </span>
            </p>
          </div>

          <p className="sign-in__legal">
            By continuing you agree to the <Link href="/terms">Terms</Link> and{" "}
            <Link href="/privacy">Privacy notice</Link>.
          </p>
        </div>

        <figure className="sign-in__art" data-enter>
          <SignInPainting />
          <div className="sign-in__eri">
            <p className="app-bubble deco-bubble deco-dither-shadow" data-enter key={status.kind}>
              {BUBBLE[status.kind]}
            </p>
            <Eri pose={status.kind === "idle" ? "wave" : "think"} size={128} />
          </div>
        </figure>
      </section>
    </OnboardingFrame>
  );
}

function SignInPainting() {
  const art = SECTION_ART["cta-dusk"];
  return (
    <picture className="sign-in__painting deco-marketing-panel">
      <source sizes="(max-width: 860px) 100vw, 46vw" srcSet={art.avifSrcset} type="image/avif" />
      <img
        alt=""
        decoding="async"
        height={art.height}
        sizes="(max-width: 860px) 100vw, 46vw"
        src={art.src}
        srcSet={art.webpSrcset}
        width={art.width}
      />
    </picture>
  );
}

/** Google's "G", kept on a white disc as Google's sign-in branding asks. */
function GoogleMark() {
  return (
    <span aria-hidden="true" className="sign-in__g">
      <svg aria-hidden="true" height="18" viewBox="0 0 48 48" width="18">
        <path
          d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.4-.4-3.5z"
          fill="#FFC107"
        />
        <path
          d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
          fill="#FF3D00"
        />
        <path
          d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
          fill="#4CAF50"
        />
        <path
          d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
          fill="#1976D2"
        />
      </svg>
    </span>
  );
}
