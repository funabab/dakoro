import { Alert, Button, ProgressBar } from "@heroui/react";
import { OnboardingStepScreen } from "./OnboardingStepScreen";
import type { DeviceDownload } from "./steps";
import { useModelDownload } from "./useModelDownload";

export interface VoiceDownloadStepProps {
  onComplete: () => void;
  download: DeviceDownload;
}

/**
 * PRD 9.1 step 3. Phonon is about 66 MB and runs on the device. The adapter
 * reports the two failures that matter on its own: the bytes arrived but the
 * browser didn't keep them ("storage may be full"), and a browser that keeps
 * no site data at all, which fails before the fetch starts.
 */
export function VoiceDownloadStep({ onComplete, download }: VoiceDownloadStepProps) {
  const model = useModelDownload(download);
  const percent = Math.round(model.progress * 100);
  const finishing = model.phase === "downloading" && model.progress >= 1;

  const status =
    model.phase === "done"
      ? "Buddy's voice is ready."
      : model.phase === "error"
        ? "The download stopped."
        : model.phase === "downloading"
          ? finishing
            ? "Finishing the download…"
            : "Downloading the voice model…"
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
            {model.phase === "error" ? "Try again" : "Download"}
          </Button>
        )
      }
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
