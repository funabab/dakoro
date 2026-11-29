import { Alert, Button } from "@heroui/react";
import { useEffect, useRef, useState } from "react";
import { setVoiceInputOff } from "~/lib/device/voice-input";
import type { FrameStepId } from "./OnboardingFrame";
import { OnboardingStepScreen } from "./OnboardingStepScreen";

type InstallPhase = "idle" | "installing" | "done" | "error";

const INSTALL_FAILED_MESSAGE =
  "Chrome didn't finish installing the speech pack. Try again, and allow the download if Chrome asks.";

function messageFor(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }
  return String(error);
}

export interface SpeechStepProps {
  onComplete: () => void;
  /** Asks Chrome to install the on-device pack (a click's activation matters). */
  install: () => Promise<boolean>;
  /** Steps finished before this one, for the tracker. */
  done?: readonly FrameStepId[];
}

/**
 * PRD 9.1 step 4. The step only appears when a pack can be installed; an
 * unsupported browser never reaches it and voice input stays off (the device
 * checks record that). Install and Skip both decide the voice-input flag for
 * the rest of the app, so the mic appears only when the pack is ready.
 */
export function SpeechStep({ onComplete, install, done }: SpeechStepProps) {
  const [phase, setPhase] = useState<InstallPhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true);

  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  function startInstall() {
    setPhase("installing");
    setError(null);
    // Until the pack is installed, the mic must not appear anywhere.
    setVoiceInputOff(true);
    // Called straight from the click: Chrome may show its own prompt.
    void install().then(
      (installed) => {
        if (!mounted.current) return;
        if (!installed) {
          setError(INSTALL_FAILED_MESSAGE);
          setPhase("error");
          return;
        }
        setVoiceInputOff(false);
        setPhase("done");
      },
      (reason: unknown) => {
        if (!mounted.current) return;
        setError(messageFor(reason));
        setPhase("error");
      },
    );
  }

  function skip() {
    setVoiceInputOff(true);
    onComplete();
  }

  const installing = phase === "installing";

  return (
    <OnboardingStepScreen
      actions={
        phase === "done" ? (
          <Button onPress={onComplete} variant="primary">
            Continue
          </Button>
        ) : (
          <>
            <Button isPending={installing} onPress={startInstall} variant="primary">
              {phase === "error" ? "Try again" : "Install the speech pack"}
            </Button>
            <Button isDisabled={installing} onPress={skip} variant="secondary">
              Skip voice input
            </Button>
          </>
        )
      }
      description={
        <p>
          Voice input uses Chrome&apos;s English speech pack, so Dakoro downloads no speech model of
          its own. Recognition happens on this computer; audio never leaves it.
        </p>
      }
      done={done}
      onContinue={onComplete}
      step="speech"
      title="Set up voice input"
    >
      <p className="text-small text-muted" role="status">
        {phase === "done"
          ? "The speech pack is installed. Voice input is on."
          : phase === "error"
            ? "The speech pack isn't installed yet."
            : "Chrome downloads the pack once; it may ask you to allow it."}
      </p>
      {phase === "error" ? (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>The speech pack didn&apos;t install</Alert.Title>
            <Alert.Description>{error}</Alert.Description>
          </Alert.Content>
        </Alert>
      ) : null}
    </OnboardingStepScreen>
  );
}
