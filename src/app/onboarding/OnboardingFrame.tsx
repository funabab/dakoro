import { Button } from "@heroui/react";
import { Moon02Icon, Sun03Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ReactNode } from "react";
import lockupDark from "../../assets/brand/logo-lockup-dark.svg";
import lockupLight from "../../assets/brand/logo-lockup-light.svg";
import { useThemeState } from "../../design-system/theme";
import { Eri, type EriPose } from "../Eri";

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
      <h1 className="app-title" data-enter id={titleId}>
        {title}
      </h1>
      {line ? (
        <p className="app-col__line" data-enter>
          {line}
        </p>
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
