import { Button } from "@heroui/react";
import { OnboardingStepScreen } from "./OnboardingStepScreen";

/**
 * PRD 9.1 step 4. Chrome installs its own English speech pack. If the browser
 * can't recognise speech on the device, the check skips this step and turns
 * voice input off; here the skip keeps that choice visible.
 */
export function SpeechStep({ onComplete }: { onComplete: () => void }) {
  return (
    <OnboardingStepScreen
      actions={
        <>
          <Button onPress={onComplete} variant="primary">
            Install the speech pack
          </Button>
          <Button onPress={onComplete} variant="secondary">
            Skip voice input
          </Button>
        </>
      }
      description={
        <p>
          Voice input uses Chrome&apos;s English speech pack, so Dakoro downloads no speech model of
          its own. Recognition happens on this computer; audio never leaves it.
        </p>
      }
      onContinue={onComplete}
      step="speech"
      title="Set up voice input"
    />
  );
}
