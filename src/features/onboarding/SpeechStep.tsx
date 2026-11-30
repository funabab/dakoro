import { Button } from "@heroui/react";
import {
  ArrowRight02Icon,
  ComputerIcon,
  Download04Icon,
  LanguageSkillIcon,
  RefreshIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useRef, useState } from "react";
import { setVoiceInputOff } from "~/lib/device/voice-input";
import { InfoTip } from "../../shared/InfoTip";
import { useWideStage } from "./DownloadStep";
import type { DownloadPhase } from "./download-progress/shared";
import { TrailProgress } from "./download-progress/TrailProgress";
import { type FrameStepId, OnboardingFrame } from "./OnboardingFrame";

/**
 * Where the speech pack is. Chrome installs it and reports no progress,
 * only whether it worked, so there is no percentage to show.
 */
export type SpeechPhase = "before" | "installing" | "done" | "failed";

const TRAIL: Record<SpeechPhase, DownloadPhase> = {
  before: "idle",
  installing: "starting",
  done: "done",
  failed: "idle",
};

function speechNote(phase: DownloadPhase) {
  if (phase === "starting") return "Chrome may ask you to confirm.";
  if (phase === "done") return "All set. Voice input is on.";
  return "";
}

export interface SpeechStepProps {
  onComplete: () => void;
  /** Asks Chrome to install the on-device pack (a click's activation matters). */
  install: () => Promise<boolean>;
  /**
   * The user's own choice, kept on the account (PRD 9.15): "off" when they
   * Skip, "on" once the pack is installed.
   */
  onChoice?: (choice: "on" | "off") => void;
  /** Steps finished before this one, for the tracker. */
  done?: readonly FrameStepId[];
}

/**
 * Onboarding step: Chrome's English speech pack, for voice input (PRD 9.1
 * step 4). The same composition as the downloads, so nothing jumps: Eri
 * waits at the start while Chrome installs (and may show its own prompt),
 * then walks the whole trail at once when it is in. A browser that can't
 * recognise speech on the device never renders this step.
 *
 * Install, Skip and a failed install all decide the voice-input flag for the
 * rest of the app, so the mic appears only when the pack is ready. A Skip is
 * the account's choice and follows the user to their other devices; Settings
 * offers to turn voice input back on (Models and storage).
 */
export function SpeechStep({ onComplete, install, onChoice, done }: SpeechStepProps) {
  const size = useWideStage() ? "m" : "s";
  const [phase, setPhase] = useState<SpeechPhase>("before");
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
    // Until the pack is installed, the mic must not appear anywhere.
    setVoiceInputOff(true);
    // Called straight from the click: Chrome may show its own prompt.
    void install().then(
      (installed) => {
        if (!mounted.current) return;
        if (!installed) {
          setPhase("failed");
          return;
        }
        setVoiceInputOff(false);
        onChoice?.("on");
        setPhase("done");
      },
      (reason: unknown) => {
        if (!mounted.current) return;
        console.error("Dakoro couldn't install the speech pack.", reason);
        setPhase("failed");
      },
    );
  }

  function skip() {
    setVoiceInputOff(true);
    onChoice?.("off");
    onComplete();
  }

  const failed = phase === "failed";
  const hint = phase === "done" ? "" : "Chrome's speech pack, so you can talk to Buddy.";
  return (
    <OnboardingFrame current="speech" done={phase === "done" ? [...(done ?? []), "speech"] : done}>
      <section aria-labelledby="speech-title" className="dlc" data-size={size}>
        <h1 className="dlc__title" data-part="title" id="speech-title" tabIndex={-1}>
          <span className="info-line">
            <span>Your voice</span>
            <InfoTip
              content={{
                text: "Chrome's speech pack lets you talk to Buddy instead of typing. It runs on this computer; your voice isn't sent anywhere.",
              }}
              label="Your voice"
            />
          </span>
        </h1>
        <p className="dlc__hint" data-part="hint">
          <span key={hint}>{hint}</span>
        </p>
        <TrailProgress
          action={
            phase === "done" ? (
              <Button onPress={onComplete} size="lg" variant="primary">
                Continue
                <HugeiconsIcon icon={ArrowRight02Icon} size={20} strokeWidth={2} />
              </Button>
            ) : failed ? (
              <span className="dlc__actions">
                <Button onPress={startInstall} size="lg" variant="primary">
                  <HugeiconsIcon icon={RefreshIcon} size={20} strokeWidth={2} />
                  Try again
                </Button>
                <Button onPress={skip} size="lg" variant="ghost">
                  Skip
                </Button>
              </span>
            ) : phase === "installing" ? (
              <Button isPending onPress={startInstall} size="lg" variant="primary">
                <HugeiconsIcon icon={Download04Icon} size={20} strokeWidth={2} />
                Install
              </Button>
            ) : (
              // Every step can be skipped (PRD 9.1), before trying as well as
              // after a failure.
              <span className="dlc__actions">
                <Button onPress={startInstall} size="lg" variant="primary">
                  <HugeiconsIcon icon={Download04Icon} size={20} strokeWidth={2} />
                  Install
                </Button>
                <Button onPress={skip} size="lg" variant="ghost">
                  Skip
                </Button>
              </span>
            )
          }
          failed={failed}
          fraction={phase === "done" ? 1 : 0}
          idleNote={
            failed ? (
              <p role="alert">Chrome didn't install it. Skip turns voice input off.</p>
            ) : (
              <ul className="dlc__facts">
                <li>
                  <HugeiconsIcon
                    aria-hidden="true"
                    icon={LanguageSkillIcon}
                    size={18}
                    strokeWidth={1.8}
                  />
                  English
                </li>
                <li>
                  <HugeiconsIcon
                    aria-hidden="true"
                    icon={ComputerIcon}
                    size={18}
                    strokeWidth={1.8}
                  />
                  On this computer
                </li>
              </ul>
            )
          }
          label="Speech pack install"
          notes={speechNote}
          phase={TRAIL[phase]}
          size={size}
        />
      </section>
    </OnboardingFrame>
  );
}
