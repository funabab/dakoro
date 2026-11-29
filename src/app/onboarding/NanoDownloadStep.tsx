import { Alert, Button, ProgressBar } from "@heroui/react";
import { OnboardingStepScreen } from "./OnboardingStepScreen";
import type { DeviceDownload } from "./steps";
import { useModelDownload } from "./useModelDownload";

export interface NanoDownloadStepProps {
  onComplete: () => void;
  download: DeviceDownload;
  /**
   * Chrome already has this download running when the screen appears (a reload
   * mid-download). It can't be re-attached automatically, so the screen asks
   * for a click that calls the download again (TECH-STACK 7.2).
   */
  downloading?: boolean;
}

/**
 * PRD 9.1 step 2. The screen owns the click, the live progress and the error
 * and retry path; the adapter owns the download itself.
 */
export function NanoDownloadStep({
  onComplete,
  download,
  downloading = false,
}: NanoDownloadStepProps) {
  const model = useModelDownload(download);
  const percent = Math.round(model.progress * 100);
  const finishing = model.phase === "downloading" && model.progress >= 1;

  const status =
    model.phase === "done"
      ? "The model is ready."
      : model.phase === "error"
        ? "The download stopped."
        : model.phase === "downloading"
          ? finishing
            ? "Finishing the download…"
            : "Downloading the model…"
          : downloading
            ? "Chrome is already downloading the model. Continue to attach to it."
            : "The download hasn't started yet.";

  return (
    <OnboardingStepScreen
      actions={
        model.phase === "done" ? (
          <Button onPress={onComplete} variant="primary">
            Continue
          </Button>
        ) : model.phase === "downloading" ? (
          <Button isPending variant="primary">
            Downloading…
          </Button>
        ) : (
          <Button onPress={model.start} variant="primary">
            {model.phase === "error" ? "Try again" : downloading ? "Continue download" : "Download"}
          </Button>
        )
      }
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
        className="max-w-md"
        value={percent}
        valueLabel={`${percent}%`}
      >
        <ProgressBar.Track>
          <ProgressBar.Fill />
        </ProgressBar.Track>
      </ProgressBar>
      <p className="text-small text-muted" role="status">
        {status}
      </p>
      {model.phase === "error" ? (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>The download didn&apos;t finish</Alert.Title>
            <Alert.Description>{model.error}</Alert.Description>
          </Alert.Content>
        </Alert>
      ) : null}
    </OnboardingStepScreen>
  );
}
