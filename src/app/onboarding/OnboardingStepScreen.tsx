import { Button } from "@heroui/react";
import type { ReactNode } from "react";
import type { EriPose } from "../Eri";
import { type FrameStepId, OnboardingFrame, StepColumn } from "./OnboardingFrame";
import type { OnboardingScreenStep } from "./steps";

/**
 * The shared frame for the onboarding steps that still carry their plain
 * functional UI while their designs are in review. The approved download and
 * explaining screens own their composition; speech and Buddy setup use this
 * until their designs leave review.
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
  done = [],
  eri,
}: {
  step: OnboardingScreenStep;
  title: string;
  description: ReactNode;
  onContinue: () => void;
  children?: ReactNode;
  actions?: ReactNode;
  done?: readonly FrameStepId[];
  eri?: EriPose;
}) {
  return (
    <OnboardingFrame current={step} done={done}>
      <StepColumn
        actions={
          actions ?? (
            <Button onPress={onContinue} variant="primary">
              Continue
            </Button>
          )
        }
        eri={eri}
        line={description}
        title={title}
        titleId={`${step}-title`}
      >
        {children}
      </StepColumn>
    </OnboardingFrame>
  );
}
