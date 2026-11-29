import { Button } from "@heroui/react";
import {
  ArrowRight02Icon,
  ComputerIcon,
  Download04Icon,
  LanguageSkillIcon,
  RefreshIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { InfoTip } from "../shell/InfoTip";
import { TIPS } from "../shell/tips";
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

/**
 * Onboarding step: Chrome's English speech pack, for voice input (PRD 9.1
 * step 4). The same composition as the downloads, so nothing jumps: Eri
 * waits at the start while Chrome installs (and may show its own prompt),
 * then walks the whole trail at once when it is in. A browser that can't
 * recognise speech on the device never sees this step.
 */
export function SpeechStep({
  phase,
  done = [],
  onInstall,
  onContinue,
  onSkip,
}: {
  phase: SpeechPhase;
  done?: readonly FrameStepId[];
  onInstall?: () => void;
  onContinue?: () => void;
  /** After a failed install: go on with voice input off. */
  onSkip?: () => void;
}) {
  const size = useWideStage() ? "m" : "s";
  const failed = phase === "failed";
  const hint = phase === "done" ? "" : "Chrome's speech pack, so you can talk to Buddy.";
  return (
    <OnboardingFrame current="speech" done={phase === "done" ? [...done, "speech"] : done}>
      <section aria-labelledby="speech-title" className="dlc" data-size={size}>
        <h1 className="dlc__title" data-part="title" id="speech-title">
          Your voice
          <InfoTip about="Your voice">{TIPS.yourVoice}</InfoTip>
        </h1>
        <p className="dlc__hint" data-part="hint">
          <span key={hint}>{hint}</span>
        </p>
        <TrailProgress
          action={
            phase === "done" ? (
              <Button onPress={onContinue} size="lg" variant="primary">
                Continue
                <HugeiconsIcon icon={ArrowRight02Icon} size={20} strokeWidth={2} />
              </Button>
            ) : failed ? (
              <span className="dlc__actions">
                <Button onPress={onInstall} size="lg" variant="primary">
                  <HugeiconsIcon icon={RefreshIcon} size={20} strokeWidth={2} />
                  Try again
                </Button>
                <Button onPress={onSkip} size="lg" variant="ghost">
                  Skip
                </Button>
              </span>
            ) : (
              <Button onPress={onInstall} size="lg" variant="primary">
                <HugeiconsIcon icon={Download04Icon} size={20} strokeWidth={2} />
                Install
              </Button>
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
