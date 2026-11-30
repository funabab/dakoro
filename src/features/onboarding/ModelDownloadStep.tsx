import { useState } from "react";
import { type DownloadModel, DownloadStep } from "./DownloadStep";
import type { FrameStepId } from "./OnboardingFrame";
import type { DeviceDownload } from "./steps";
import { useModelDownload } from "./useModelDownload";

export interface ModelDownloadStepProps {
  model: DownloadModel;
  onComplete: () => void;
  download: DeviceDownload;
  /**
   * Chrome already has this download running when the screen appears (a reload
   * mid-download). It can't be re-attached automatically, so the screen asks
   * for a click that calls the download again (TECH-STACK 7.2).
   */
  downloading?: boolean;
  /** Steps finished before this one, for the tracker. */
  done?: readonly FrameStepId[];
  /** Leave this model out; the step shows Skip when given. */
  onSkip?: () => void;
}

/**
 * The real download behind the approved composition: the screen owns the
 * click, the live progress, the error and the retry; the adapter owns the
 * download itself.
 */
export function ModelDownloadStep({
  model,
  onComplete,
  download,
  downloading = false,
  done,
  onSkip,
}: ModelDownloadStepProps) {
  const state = useModelDownload(download);
  // The trail never moves backwards within an attempt; a retry is a new one,
  // so its key remounts the trail at 0 instead of holding the failed fraction.
  const [attempt, setAttempt] = useState(0);

  return (
    <DownloadStep
      attempt={attempt}
      done={done}
      error={state.error}
      fraction={state.progress}
      model={model}
      onContinue={onComplete}
      onSkip={onSkip}
      onDownload={() => {
        setAttempt((count) => count + 1);
        state.start();
      }}
      phase={state.phase === "idle" ? "before" : state.phase}
      resume={downloading}
    />
  );
}
