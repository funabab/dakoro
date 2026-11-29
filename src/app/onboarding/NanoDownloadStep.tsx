import { ProgressBar } from "@heroui/react";
import { OnboardingStepScreen } from "./OnboardingStepScreen";

/**
 * PRD 9.1 step 2. The real download and its progress belong to the device
 * checks; this shell shows the size, the component and the way forward.
 */
export function NanoDownloadStep({ onComplete }: { onComplete: () => void }) {
  return (
    <OnboardingStepScreen
      description={
        <p>
          Dakoro reads your screen with Gemini Nano, the AI built into Chrome. It is several
          gigabytes and downloads once. Your screen never leaves this device.
        </p>
      }
      onContinue={onComplete}
      step="nano-download"
      title="Download the on-device model"
    >
      <ProgressBar
        aria-label="On-device model download"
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
