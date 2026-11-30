import { createFileRoute } from "@tanstack/react-router";
import { OnboardingStep } from "../features/onboarding/OnboardingStep";

export const Route = createFileRoute("/app/onboarding/$step")({
  component: OnboardingRoute,
});

function OnboardingRoute() {
  const { step } = Route.useParams();
  return <OnboardingStep step={step} />;
}
