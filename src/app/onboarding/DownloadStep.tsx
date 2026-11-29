import { Button } from "@heroui/react";
import {
  ArrowRight02Icon,
  ComputerIcon,
  Download04Icon,
  HardDriveIcon,
  Shield01Icon,
  Wifi01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { useSyncExternalStore } from "react";
import { InfoTip } from "../shell/InfoTip";
import { TIPS } from "../shell/tips";
import { type DownloadPhase, percentOf } from "./download-progress/shared";
import { TrailProgress } from "./download-progress/TrailProgress";
import { type FrameStepId, OnboardingFrame } from "./OnboardingFrame";

const WIDE = "(min-width: 861px)";

/** Phones get the compact size; everything wider gets the approved one. */
export function useWideStage() {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(WIDE);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia(WIDE).matches,
    () => true,
  );
}

type Fact = { icon: IconSvgElement; label: string; tip?: string };

/** The voice model is small and the app fetches it, so Nano's "big one" lines don't fit. */
function voiceNote(phase: DownloadPhase, fraction: number) {
  if (phase === "idle") return "";
  if (phase === "starting") return "Starting the download.";
  if (phase === "finishing") return "Getting it ready.";
  if (phase === "done") return "All set. It stays on this computer.";
  return percentOf(fraction) < 50 ? "Off it goes. This one's quick." : "Nearly there.";
}

/** One title, one line of instruction, and the facts as icons with two or three words. */
const MODELS: Record<
  "nano" | "voice",
  {
    step: FrameStepId;
    title: string;
    why: string;
    facts: Fact[];
    notes?: (phase: DownloadPhase, fraction: number) => string;
  }
> = {
  nano: {
    step: "nano-download",
    title: "Gemini Nano",
    why: "Chrome's built-in AI. Buddy uses it to see your screen.",
    facts: [
      { icon: HardDriveIcon, label: "Several GB" },
      { icon: Wifi01Icon, label: "Best on Wi-Fi" },
      { icon: Shield01Icon, label: "Private", tip: TIPS.private },
    ],
  },
  voice: {
    step: "voice-download",
    title: "Buddy's voice",
    why: "A small voice model, so Buddy can talk to you.",
    facts: [
      { icon: HardDriveIcon, label: "66 MB" },
      { icon: ComputerIcon, label: "On this computer" },
    ],
    notes: voiceNote,
  },
};

/**
 * Onboarding step: download a model (PRD 9.1 steps 2 and 3). The size is
 * shown before starting; the download itself only reports a 0–1 fraction.
 * The screen is one composition whose parts keep their place and size in
 * every phase, so nothing jumps between before, downloading and done.
 */
export function DownloadStep({
  model = "nano",
  phase,
  fraction,
  done = [],
  onDownload,
  onContinue,
}: {
  model?: "nano" | "voice";
  phase: "before" | DownloadPhase;
  fraction: number;
  done?: readonly FrameStepId[];
  onDownload?: () => void;
  onContinue?: () => void;
}) {
  const size = useWideStage() ? "m" : "s";
  const copy = MODELS[model];
  const isDone = phase === "done";
  const isBefore = phase === "before" || phase === "idle";
  const hint = isBefore ? copy.why : isDone ? "" : "Keep this tab open.";
  const titleId = `${model}-title`;
  return (
    <OnboardingFrame current={copy.step} done={isDone ? [...done, copy.step] : done}>
      <section aria-labelledby={titleId} className="dlc" data-size={size}>
        <h1 className="dlc__title" data-part="title" id={titleId}>
          {copy.title}
        </h1>
        <p className="dlc__hint" data-part="hint">
          <span key={hint}>{hint}</span>
        </p>
        <TrailProgress
          action={
            isBefore ? (
              <Button onPress={onDownload} size="lg" variant="primary">
                <HugeiconsIcon icon={Download04Icon} size={20} strokeWidth={2} />
                Download
              </Button>
            ) : (
              <Button onPress={onContinue} size="lg" variant="primary">
                Continue
                <HugeiconsIcon icon={ArrowRight02Icon} size={20} strokeWidth={2} />
              </Button>
            )
          }
          fraction={isBefore ? 0 : fraction}
          idleNote={
            <ul className="dlc__facts">
              {copy.facts.map((fact) => (
                <li key={fact.label}>
                  <HugeiconsIcon aria-hidden="true" icon={fact.icon} size={18} strokeWidth={1.8} />
                  {fact.label}
                  {fact.tip ? <InfoTip about={fact.label}>{fact.tip}</InfoTip> : null}
                </li>
              ))}
            </ul>
          }
          label={`${copy.title} download`}
          notes={copy.notes}
          phase={isBefore ? "idle" : phase}
          size={size}
        />
      </section>
    </OnboardingFrame>
  );
}
