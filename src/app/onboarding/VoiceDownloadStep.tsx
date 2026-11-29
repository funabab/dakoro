import { ProgressBar } from "@heroui/react";
import { OnboardingStepScreen } from "./OnboardingStepScreen";

/**
 * PRD 9.1 step 3. The Phonon voice model is about 66 MB and runs on the
 * device; the real download lives with the device checks.
 */
export function VoiceDownloadStep({ onComplete }: { onComplete: () => void }) {
  return (
    <OnboardingStepScreen
      description={
        <p>
          Buddy&apos;s voice is a small English model, about 66 MB. It downloads once and runs on
          this computer.
        </p>
      }
      onContinue={onComplete}
      step="voice-download"
      title="Download Buddy's voice"
    >
      <ProgressBar
        aria-label="Voice model download"
        aria-valuetext="Not started"
        className="max-w-md"
        value={0}
      >
        <ProgressBar.Track>
          <ProgressBar.Fill />
        </ProgressBar.Track>
      </ProgressBar>
      <p className="text-small text-muted">The download hasn&apos;t started yet.</p>
    </OnboardingStepScreen>
  );
}
