import { Button } from "@heroui/react";
import { OnboardingStepScreen } from "./OnboardingStepScreen";

/**
 * PRD 9.1 step 5, optional. The avatar picker and name come with the approved
 * design; everything has a default, so Skip is always available.
 */
export function BuddySetupStep({ onComplete }: { onComplete: () => void }) {
  return (
    <OnboardingStepScreen
      actions={
        <>
          <Button onPress={onComplete} variant="primary">
            Continue
          </Button>
          <Button onPress={onComplete} variant="secondary">
            Skip for now
          </Button>
        </>
      }
      description={
        <p>
          Buddy is your AI partner and always called Buddy. You can pick its look and the name it
          calls you later, in Settings. Everything starts with a default, so you can skip this now.
        </p>
      }
      onContinue={onComplete}
      step="buddy-setup"
      title="Meet Buddy"
    />
  );
}
