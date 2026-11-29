import { useCallback, useEffect, useRef, useState } from "react";
import type { DownloadPhase } from "./download-progress/shared";
import type { DeviceDownload } from "./steps";

export interface ModelDownload {
  phase: DownloadPhase;
  /** 0–1. It reaches 1 only when the model is actually ready. */
  progress: number;
  error: string | null;
  /** Call from the click handler: Chrome's user activation must still be live. */
  start(): void;
}

function messageFor(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }
  return String(error);
}

/**
 * One model download for an onboarding screen (PRD 9.1 steps 2 and 3).
 *
 * `start()` passes the click straight to `download` with no await in between:
 * Chrome needs the click's user activation to start a download. Leaving the
 * screen aborts the attempt, and a late result is ignored, so an unmounted
 * screen never updates state. A failed attempt can be started again.
 *
 * The phases are the honest ones Chrome allows: `starting` until the first
 * fraction above zero, `finishing` while the fraction is 1 but the promise
 * has not resolved, and `error` when it rejects.
 */
export function useModelDownload(download: DeviceDownload): ModelDownload {
  const [phase, setPhase] = useState<DownloadPhase>("idle");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const attempt = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      attempt.current?.abort();
    },
    [],
  );

  const start = useCallback(() => {
    attempt.current?.abort();
    const controller = new AbortController();
    attempt.current = controller;
    setPhase("starting");
    setProgress(0);
    setError(null);

    void download((fraction) => {
      if (controller.signal.aborted) return;
      setProgress(fraction);
      setPhase(fraction >= 1 ? "finishing" : fraction > 0 ? "downloading" : "starting");
    }, controller.signal).then(
      () => {
        if (controller.signal.aborted) return;
        setProgress(1);
        setPhase("done");
      },
      (reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(messageFor(reason));
        setPhase("error");
      },
    );
  }, [download]);

  return { phase, progress, error, start };
}
