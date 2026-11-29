import { Button } from "@heroui/react";
import { Moon02Icon, Sun03Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ReactNode } from "react";
import lockupDark from "../../assets/brand/logo-lockup-dark.svg";
import lockupLight from "../../assets/brand/logo-lockup-light.svg";
import { useThemeState } from "../../design-system/theme";

/** The onboarding steps shown in the step frame, in order. */
export const ONBOARDING_FRAME_STEPS = [
  { id: "nano-download", label: "Gemini Nano" },
  { id: "voice-download", label: "Voice" },
  { id: "speech", label: "Speech" },
  { id: "buddy-setup", label: "Buddy", optional: true },
] as const;

export type FrameStepId = (typeof ONBOARDING_FRAME_STEPS)[number]["id"];

/**
 * Full-screen frame for sign-in, device checks and onboarding steps: the
 * Dakoro mark, an optional step tracker and the theme switch, over a
 * centred content area. No app chrome.
 */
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
  return (
    <div className="app-frame">
      <header className="app-frame__bar">
        <span className="app-frame__mark">
          <img alt="Dakoro" className="app-mark-light" height={40} src={lockupLight} width={156} />
          <img alt="Dakoro" className="app-mark-dark" height={40} src={lockupDark} width={156} />
        </span>
        {current ? <StepTracker current={current} done={done} /> : <span />}
        <ThemeButton />
      </header>
      <main className="app-frame__main" id="main">
        {children}
      </main>
    </div>
  );
}

function StepTracker({ current, done }: { current: FrameStepId; done: readonly FrameStepId[] }) {
  const index = ONBOARDING_FRAME_STEPS.findIndex((step) => step.id === current);
  const step = ONBOARDING_FRAME_STEPS[index];
  return (
    <nav aria-label="Setup progress" className="app-steps">
      <p className="app-steps__count">
        Step {index + 1} of {ONBOARDING_FRAME_STEPS.length}
        <span className="app-steps__current-name"> · {step?.label}</span>
      </p>
      <ol className="app-steps__list">
        {ONBOARDING_FRAME_STEPS.map((item, i) => {
          const isDone = done.includes(item.id);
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
                {"optional" in item ? (
                  <span className="app-steps__optional"> (optional)</span>
                ) : null}
                {isDone ? <span className="sr-only"> (done)</span> : null}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** Light/dark switch as a ghost icon button. */
export function ThemeButton() {
  const state = useThemeState();
  const dark = state?.resolvedTheme === "dark";
  return (
    <Button
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      className="app-frame__theme"
      isDisabled={!state}
      isIconOnly
      onPress={() => state?.setTheme(dark ? "light" : "dark")}
      size="md"
      variant="ghost"
    >
      <HugeiconsIcon icon={dark ? Sun03Icon : Moon02Icon} size={20} strokeWidth={1.8} />
    </Button>
  );
}

/**
 * A step's layout. `split` (default) puts copy and actions on the left and
 * a visual stage on the right. `stage` makes the stage the screen: the
 * title and lead share one row above a full-width stage, with the rest
 * under it (used where the progress is the star). Both stack on phones in
 * reading order.
 */
export function StepLayout({
  eyebrow,
  title,
  lead,
  children,
  actions,
  stage,
  titleId,
  layout = "split",
}: {
  layout?: "split" | "stage";
  eyebrow?: string;
  title: ReactNode;
  lead?: ReactNode;
  /** Extra copy column content between the lead and the actions. */
  children?: ReactNode;
  actions?: ReactNode;
  stage?: ReactNode;
  titleId?: string;
}) {
  return (
    <section aria-labelledby={titleId} className="app-step" data-layout={layout}>
      <div className="app-step__head" data-enter>
        <div>
          {eyebrow ? <p className="app-eyebrow">{eyebrow}</p> : null}
          <h1 className="app-title" id={titleId}>
            {title}
          </h1>
        </div>
        {lead ? <div className="app-lead">{lead}</div> : null}
      </div>
      {children ? (
        <div className="app-step__body" data-enter>
          {children}
        </div>
      ) : null}
      {stage ? (
        <div className="app-step__stage" data-enter>
          {stage}
        </div>
      ) : null}
      {actions ? (
        <div className="app-step__actions" data-enter>
          {actions}
        </div>
      ) : null}
    </section>
  );
}
