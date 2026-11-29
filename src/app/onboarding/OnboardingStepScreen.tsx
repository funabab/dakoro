import { Button } from "@heroui/react";
import type { ReactNode } from "react";
import { ONBOARDING_STEP_ORDER, type OnboardingScreenStep } from "./steps";

/**
 * The shared frame for the four onboarding steps. Deliberately plain: the
 * approved design drops its visuals in here without changing the flow.
 *
 * The screens are presentational; the route supplies `onContinue` so the gate
 * stays the only owner of step completion.
 */
export function OnboardingStepScreen({
  step,
  title,
  description,
  onContinue,
  children,
  actions,
}: {
  step: OnboardingScreenStep;
  title: string;
  description: ReactNode;
  onContinue: () => void;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  const position = ONBOARDING_STEP_ORDER.indexOf(step) + 1;

  return (
    <section aria-labelledby={`${step}-title`} className="app-screen app-screen--narrow">
      <p className="text-caption text-muted tracking-widest uppercase">
        Step {position} of {ONBOARDING_STEP_ORDER.length}
      </p>
      <div className="grid gap-3">
        <h1 className="font-display text-h1 font-bold" id={`${step}-title`} tabIndex={-1}>
          {title}
        </h1>
        <div className="text-body-l text-muted grid gap-3">{description}</div>
      </div>
      {children}
      <div className="app-actions">
        {actions ?? (
          <Button onPress={onContinue} variant="primary">
            Continue
          </Button>
        )}
      </div>
    </section>
  );
}
