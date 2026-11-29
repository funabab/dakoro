import { Button } from "@heroui/react";
import {
  ArrowRight02Icon,
  Download04Icon,
  HardDriveIcon,
  Shield01Icon,
  Wifi01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { type ComponentType, useSyncExternalStore } from "react";
import { BrushstrokeProgress } from "./download-progress/BrushstrokeProgress";
import { JarProgress } from "./download-progress/JarProgress";
import type { DownloadPhase, DownloadProgressProps } from "./download-progress/shared";
import { TrailProgress } from "./download-progress/TrailProgress";
import { type FrameStepId, OnboardingFrame, StepLayout } from "./OnboardingFrame";
import { StageCard } from "./StageCard";

export type ProgressConcept = "brush" | "trail" | "jar";

const CONCEPT: Record<ProgressConcept, ComponentType<DownloadProgressProps>> = {
  brush: BrushstrokeProgress,
  trail: TrailProgress,
  jar: JarProgress,
};

const WIDE = "(min-width: 861px)";

/** Whether there's room for the hero-sized progress (not on phones). */
function useWideStage() {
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

const FACTS: { icon: IconSvgElement; title: string; text: string }[] = [
  {
    icon: HardDriveIcon,
    title: "Several gigabytes, once",
    text: "Chrome keeps it, so this happens only on the first visit.",
  },
  {
    icon: Wifi01Icon,
    title: "Best on Wi-Fi",
    text: "It's big, so an unmetered connection helps.",
  },
  {
    icon: Shield01Icon,
    title: "Nothing about you is sent",
    text: "It's a plain download from Google to Chrome.",
  },
];

/**
 * Onboarding step: download Gemini Nano (PRD 9.1 step 2). `before` shows
 * the size and what it's for; the download itself only reports a 0–1
 * fraction, shown by the chosen progress concept.
 */
export function NanoDownloadStep({
  phase,
  fraction,
  concept,
  done = [],
  onDownload,
  onContinue,
}: {
  phase: "before" | DownloadPhase;
  fraction: number;
  concept: ProgressConcept;
  done?: readonly FrameStepId[];
  onDownload?: () => void;
  onContinue?: () => void;
}) {
  const Progress = CONCEPT[concept];
  const wide = useWideStage();
  const isDone = phase === "done";
  const isBefore = phase === "before";
  // Concept B already has Eri on the path; the others get Eri on the card.
  const eri =
    concept === "trail"
      ? undefined
      : isBefore
        ? ({ pose: "point", flip: true } as const)
        : isDone
          ? ({ pose: "cheer" } as const)
          : undefined;

  return (
    <OnboardingFrame current="nano-download" done={isDone ? [...done, "nano-download"] : done}>
      <StepLayout
        layout="stage"
        actions={
          isBefore ? (
            <>
              <Button onPress={onDownload} size="lg" variant="primary">
                <HugeiconsIcon icon={Download04Icon} size={20} strokeWidth={2} />
                Download Gemini Nano
              </Button>
              <p className="app-note">You'll only do this once.</p>
            </>
          ) : isDone ? (
            <Button onPress={onContinue} size="lg" variant="primary">
              Continue
              <HugeiconsIcon icon={ArrowRight02Icon} size={20} strokeWidth={2} />
            </Button>
          ) : (
            <p className="app-note">
              Keep this tab open. You can use other tabs while Chrome downloads.
            </p>
          )
        }
        eyebrow={isDone ? "that's the big one" : "the big one first"}
        lead={
          isBefore ? (
            <p>
              Gemini Nano is the AI built into Chrome. Buddy uses it to read your screen right here,
              so your screen never leaves this computer.
            </p>
          ) : isDone ? (
            <p>Buddy can now read your screen on this computer. Next up: Buddy's voice.</p>
          ) : (
            <p>
              Chrome is fetching it from Google. It's several gigabytes, so it can sit still for a
              bit and then leap ahead.
            </p>
          )
        }
        stage={
          <StageCard eri={eri} size="hero">
            <Progress
              fraction={isBefore ? 0 : fraction}
              label="Gemini Nano"
              phase={isBefore ? "idle" : phase}
              showNote
              size={wide ? "hero" : "regular"}
            />
          </StageCard>
        }
        title={
          isBefore
            ? "Let's get Gemini Nano"
            : isDone
              ? "Gemini Nano is ready"
              : "Downloading Gemini Nano"
        }
        titleId="nano-title"
      >
        {isBefore ? (
          <ul className="facts">
            {FACTS.map((fact) => (
              <li className="facts__item" key={fact.title}>
                <span aria-hidden="true" className="facts__icon">
                  <HugeiconsIcon icon={fact.icon} size={20} strokeWidth={1.8} />
                </span>
                <span>
                  <strong className="facts__title">{fact.title}</strong>
                  <span className="facts__text">{fact.text}</span>
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </StepLayout>
    </OnboardingFrame>
  );
}
