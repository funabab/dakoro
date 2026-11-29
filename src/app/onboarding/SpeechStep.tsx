import { Alert, Button } from "@heroui/react";
import { useEffect, useRef, useState } from "react";
import { setVoiceInputOff, skipVoiceInput, turnVoiceInputOn } from "~/lib/device/voice-input";
import { type FrameStepId, OnboardingFrame, StepColumn } from "./OnboardingFrame";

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
 * the rest of the app, so the mic appears only when the pack is ready. A Skip
 * is remembered on this device, so the step does not ask again on the next
 * open (Settings will offer to turn voice input back on).
 *
 * Plain functional UI until its own design leaves review; it uses the shared
 * step frame so the flow keeps one look.
 */
export function SpeechStep({ onComplete, install, done }: SpeechStepProps) {
  const [phase, setPhase] = useState<InstallPhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(false);

  // Set on setup, cleared on cleanup: React's development double-invoke runs
  // setup → cleanup → setup, so the cleanup must not leave the flag false.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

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
        turnVoiceInputOn();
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
    skipVoiceInput();
    onComplete();
  }

  const installing = phase === "installing";

  return (
    <OnboardingFrame current="speech" done={done}>
      <StepColumn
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
        eri="point"
        line="Chrome's English speech pack, so Dakoro downloads no speech model of its own. Recognition stays on this computer."
        title="Set up voice input"
        titleId="speech-title"
      >
        <p className="text-small text-muted" role="status">
          {phase === "done"
            ? "The speech pack is installed. Voice input is on."
            : phase === "error"
              ? "The speech pack isn't installed yet."
              : "Chrome downloads the pack once; it may ask you to allow it."}
        </p>
        {phase === "error" ? (
          <Alert className="mt-3" status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>The speech pack didn&apos;t install</Alert.Title>
              <Alert.Description>{error}</Alert.Description>
            </Alert.Content>
          </Alert>
        ) : null}
      </StepColumn>
    </OnboardingFrame>
  );
}
