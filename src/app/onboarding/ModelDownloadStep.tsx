import { DownloadStep } from "./DownloadStep";
import type { FrameStepId } from "./OnboardingFrame";
import type { DeviceDownload } from "./steps";
import { useModelDownload } from "./useModelDownload";

export interface ModelDownloadStepProps {
  model: "nano" | "voice";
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
}: ModelDownloadStepProps) {
  const state = useModelDownload(download);
  return (
    <DownloadStep
      done={done}
      error={state.error}
      fraction={state.progress}
      model={model}
      onContinue={onComplete}
      onDownload={state.start}
      phase={state.phase === "idle" ? "before" : state.phase}
      resume={downloading}
    />
  );
}
