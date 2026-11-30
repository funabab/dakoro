import { Tick02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { createContext, type ReactNode, useContext, useSyncExternalStore } from "react";
import { readerRoute, subscribeReaderRoute } from "~/lib/models/route";
import lockupDark from "../../assets/brand/logo-lockup-dark.svg";
import lockupLight from "../../assets/brand/logo-lockup-light.svg";
import { Eri, type EriPose } from "../../shared/Eri";
import type { OnboardingStepId } from "./steps";

interface FrameStep {
  readonly id: "nano-download" | "reader-download" | "voice-download" | "speech" | "buddy-setup";
  readonly label: string;
  readonly optional?: true;
}

const SHARED_FRAME_STEPS: readonly FrameStep[] = [
  { id: "voice-download", label: "Voice" },
  { id: "speech", label: "Speech" },
  { id: "buddy-setup", label: "Buddy", optional: true },
];

/** The onboarding steps shown in the step frame, in order, with Gemini Nano. */
export const ONBOARDING_FRAME_STEPS: readonly FrameStep[] = [
  { id: "nano-download", label: "Gemini Nano" },
  ...SHARED_FRAME_STEPS,
];

/**
 * The same four on a device without Gemini Nano: its first download is the
 * text reader instead (PRD 9.1). The notice before it is not a numbered step.
 */
export const CLOUD_FRAME_STEPS: readonly FrameStep[] = [
  { id: "reader-download", label: "Text reader" },
  ...SHARED_FRAME_STEPS,
];

export type FrameStepId = FrameStep["id"];

/** The tracker's finished ticks: every setup step the gate no longer reports as missing. */
export function frameDoneSteps(missing: readonly OnboardingStepId[]): FrameStepId[] {
  const ids = new Set<FrameStepId>(
    [...ONBOARDING_FRAME_STEPS, ...CLOUD_FRAME_STEPS].map((step) => step.id),
  );
  return [...ids].filter((id) => !missing.includes(id));
}

/**
 * Full-screen frame for sign-in, device checks and onboarding steps: the
 * Dakoro mark and an optional step tracker over a centred content area.
 * No app chrome and no theme button: the app follows the system theme,
 * and changing it is a Settings option only (owner, round 4; PRD 9.15).
 */
/**
 * Whether the step is shown on its own, because Settings sent the person
 * here to set one thing up (PRD 9.15). The frame then has no step tracker:
 * there is one step, and it leads back to Settings.
 */
export const OnboardingSolo = createContext(false);

export function OnboardingFrame({
  current,
  done = [],
  children,
}: {
  /** The step being shown. Omit for screens outside the numbered steps. */
  current?: FrameStepId;
  /** Steps already finished (on this or an earlier visit). */
  done?: readonly FrameStepId[];
  children: ReactNode;
}) {
  const solo = useContext(OnboardingSolo);
  return (
    <div className="app-frame">
      <header className="app-frame__bar">
        {/* The mark goes home, to the landing page (owner, 2026-11-30). A
            plain link: the landing page is a prerendered document. Leaving
            mid-download is safe: the gate brings the step back on return. */}
        <a aria-label="Dakoro home" className="app-frame__mark" href="/">
          <img alt="" className="app-mark-light" height={40} src={lockupLight} width={156} />
          <img alt="" className="app-mark-dark" height={40} src={lockupDark} width={156} />
        </a>
        {/* A step reopened from Settings stands alone: no tracker (PRD 9.15). */}
        {current && !solo ? <StepTracker current={current} done={done} /> : null}
      </header>
      {/* Focusable so the gate can fall back to it when a screen has no h1. */}
      <main className="app-frame__main" id="main" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}

function StepTracker({ current, done }: { current: FrameStepId; done: readonly FrameStepId[] }) {
  // Which first step this device has is the gate's decision (PRD 8.2); the
  // step being shown always wins, so a screen rendered on its own is right.
  const route = useSyncExternalStore(subscribeReaderRoute, readerRoute, () => "device" as const);
  const steps =
    current === "reader-download" || (route === "cloud" && current !== "nano-download")
      ? CLOUD_FRAME_STEPS
      : ONBOARDING_FRAME_STEPS;
  const index = steps.findIndex((step) => step.id === current);
  const step = steps[index];
  return (
    <nav aria-label="Setup progress" className="app-steps">
      <p className="app-steps__count">
        Step {index + 1} of {steps.length}
        <span className="app-steps__current-name"> · {step?.label}</span>
      </p>
      <ol className="app-steps__list">
        {steps.map((item, i) => {
          // Only a step the user has reached can show a tick. A later one
          // the gate will pass over (speech in a browser that can't
          // recognise it, a model already here, a Skip kept on the account)
          // stays a plain number: ticked ahead of time, it read as if the
          // setup had jumped a step (owner, 2026-11-30).
          const isDone = i <= index && done.includes(item.id);
          const isCurrent = item.id === current;
          return (
            <li
              aria-current={isCurrent ? "step" : undefined}
              className="app-steps__item"
              data-done={isDone || undefined}
              data-state={isCurrent ? "current" : isDone ? "done" : "todo"}
              key={item.id}
            >
              <span aria-hidden="true" className="app-steps__dot">
                {isDone ? <HugeiconsIcon icon={Tick02Icon} size={14} strokeWidth={3} /> : i + 1}
              </span>
              <span className="app-steps__label">
                {item.label}
                {item.optional ? <span className="app-steps__optional"> (optional)</span> : null}
                {isDone ? <span className="sr-only"> (done)</span> : null}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/**
 * A step that explains instead of downloading (Prompt API missing, can't
 * run): one centred column with a silent Eri, one title, at most one short
 * line, the content as icon rows, then the actions. No card around it.
 */
export function StepColumn({
  eri,
  title,
  titleId,
  line,
  children,
  actions,
}: {
  eri?: EriPose;
  title: ReactNode;
  titleId: string;
  /** The one line of instruction. */
  line?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <section aria-labelledby={titleId} className="app-col">
      {eri ? <Eri pose={eri} size={72} /> : null}
      <h1 className="app-title" data-enter id={titleId} tabIndex={-1}>
        {title}
      </h1>
      {line ? (
        <div className="app-col__line" data-enter>
          {line}
        </div>
      ) : null}
      {children ? (
        <div className="app-col__body" data-enter>
          {children}
        </div>
      ) : null}
      {actions ? (
        <div className="app-col__actions" data-enter>
          {actions}
        </div>
      ) : null}
    </section>
  );
}
