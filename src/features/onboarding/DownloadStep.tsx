import { Button } from "@heroui/react";
import {
  ArrowRight02Icon,
  ComputerIcon,
  Download04Icon,
  HardDriveIcon,
  RefreshIcon,
  Shield01Icon,
  Wifi01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { useSyncExternalStore } from "react";
import { InfoTip } from "../../shared/InfoTip";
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
  if (phase === "idle" || phase === "error") return "";
  if (phase === "starting") return "Starting the download.";
  if (phase === "finishing") return "Getting it ready.";
  if (phase === "done") return "All set. It stays on this computer.";
  return percentOf(fraction) < 50 ? "Off it goes. This one's quick." : "Nearly there.";
}

export type DownloadModel = "nano" | "voice" | "reader";

/** The text reader is tens of megabytes and the app fetches it, like the voice. */
function readerNote(phase: DownloadPhase, fraction: number) {
  if (phase === "idle" || phase === "error") return "";
  if (phase === "starting") return "Starting the download.";
  if (phase === "finishing") return "Starting it up on this computer.";
  if (phase === "done") return "All set. It runs on this computer.";
  return percentOf(fraction) < 50 ? "Off it goes." : "Nearly there.";
}

/** One title, one line of instruction, and the facts as icons with two or three words. */
const MODELS: Record<
  DownloadModel,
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
      {
        icon: Shield01Icon,
        label: "Private",
        tip: "Gemini Nano runs on this computer. Nothing about you is sent to download it.",
      },
    ],
  },
  reader: {
    step: "reader-download",
    title: "Text reader",
    why: "A small model that reads the words on your screen, on this computer.",
    facts: [
      { icon: HardDriveIcon, label: "About 15 MB" },
      { icon: ComputerIcon, label: "On this computer" },
      {
        icon: Shield01Icon,
        label: "No pictures sent",
        tip: "The text reader runs on this computer. Your screen is never sent as a picture; only its words are, with private details taken out.",
      },
    ],
    notes: readerNote,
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
  error = null,
  resume = false,
  attempt = 0,
  done = [],
  onDownload,
  onContinue,
  onSkip,
}: {
  model?: DownloadModel;
  phase: "before" | DownloadPhase;
  fraction: number;
  /** What stopped the download; shown on the live line with Try again in the slot. */
  error?: string | null;
  /** Chrome already has this download running (a reload mid-download). */
  resume?: boolean;
  /** Changes on every attempt, so a retry starts the trail from 0 again. */
  attempt?: number;
  done?: readonly FrameStepId[];
  onDownload?: () => void;
  onContinue?: () => void;
  /**
   * Leave this model out (PRD 9.1: every step can be skipped). Offered
   * before the download starts and after it fails, never while it runs.
   */
  onSkip?: () => void;
}) {
  const size = useWideStage() ? "m" : "s";
  const copy = MODELS[model];
  const isDone = phase === "done";
  const failed = phase === "error";
  const isBefore = phase === "before" || phase === "idle";

  const skip = onSkip ? (
    <Button onPress={onSkip} size="lg" variant="ghost">
      Skip
    </Button>
  ) : null;
  const start = failed ? (
    <Button onPress={onDownload} size="lg" variant="primary">
      <HugeiconsIcon icon={RefreshIcon} size={20} strokeWidth={2} />
      Try again
    </Button>
  ) : (
    <Button onPress={onDownload} size="lg" variant="primary">
      <HugeiconsIcon icon={resume ? ArrowRight02Icon : Download04Icon} size={20} strokeWidth={2} />
      {resume ? "Continue download" : "Download"}
    </Button>
  );
  const action =
    failed || isBefore ? (
      skip ? (
        <span className="dlc__actions">
          {start}
          {skip}
        </span>
      ) : (
        start
      )
    ) : isDone ? (
      <Button onPress={onContinue} size="lg" variant="primary">
        Continue
        <HugeiconsIcon icon={ArrowRight02Icon} size={20} strokeWidth={2} />
      </Button>
    ) : null;

  // The title never changes; the state is carried by Eri, the slot and the line.
  const hint = isBefore ? copy.why : isDone || failed ? "" : "Keep this tab open.";
  const titleId = `${model}-title`;
  return (
    <OnboardingFrame current={copy.step} done={isDone ? [...done, copy.step] : done}>
      <section
        aria-labelledby={titleId}
        className="dlc"
        data-phase={failed ? "error" : undefined}
        data-size={size}
      >
        <h1 className="dlc__title" data-part="title" id={titleId} tabIndex={-1}>
          {copy.title}
        </h1>
        <p className="dlc__hint" data-part="hint">
          <span key={hint}>{hint}</span>
        </p>
        <TrailProgress
          action={action}
          error={failed ? (error ?? "The download stopped.") : null}
          key={attempt}
          fraction={isBefore ? 0 : fraction}
          idleNote={
            <ul className="dlc__facts">
              {copy.facts.map((fact) => (
                <li key={fact.label}>
                  <HugeiconsIcon aria-hidden="true" icon={fact.icon} size={18} strokeWidth={1.8} />
                  {fact.tip ? (
                    <span className="info-line">
                      <span>{fact.label}</span>
                      <InfoTip content={{ text: fact.tip }} label={fact.label} />
                    </span>
                  ) : (
                    fact.label
                  )}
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
