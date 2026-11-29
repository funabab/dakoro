import { useCallback, useEffect, useRef, useState } from "react";
import type { DownloadPhase } from "../onboarding/download-progress/shared";

export interface SimulatedReport {
  /** Milliseconds after the run starts. */
  at: number;
  fraction: number;
  phase: DownloadPhase;
}

function creep(from: number, to: number, start: number, every: number, by: number) {
  const reports: SimulatedReport[] = [];
  let at = start;
  for (let f = from; f <= to + 1e-9; f += by) {
    reports.push({ at, fraction: Math.min(1, f), phase: "downloading" });
    at += every;
  }
  return reports;
}

/**
 * What Chrome's `downloadprogress` events look like for Gemini Nano: a
 * long silence at 0, a jump, uneven creeping, stalls, more jumps, then an
 * unpacking pause at 100% before the model is available.
 */
export const NANO_RUN: SimulatedReport[] = [
  { at: 0, fraction: 0, phase: "starting" },
  ...creep(0.04, 0.16, 3200, 520, 0.03),
  ...creep(0.38, 0.56, 7400, 480, 0.03),
  ...creep(0.81, 1, 12400, 420, 0.038),
  { at: 15200, fraction: 1, phase: "finishing" },
  { at: 18000, fraction: 1, phase: "done" },
];

/** The 66 MB voice model: same events, much faster. */
export const VOICE_RUN: SimulatedReport[] = [
  { at: 0, fraction: 0, phase: "starting" },
  ...creep(0.12, 1, 700, 260, 0.11),
  { at: 3000, fraction: 1, phase: "finishing" },
  { at: 3600, fraction: 1, phase: "done" },
];

export function useDownloadSimulation(initial: { fraction: number; phase: DownloadPhase }) {
  const [state, setState] = useState(initial);
  const [runId, setRunId] = useState(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const stop = useCallback(() => {
    for (const timer of timers.current) clearTimeout(timer);
    timers.current = [];
  }, []);

  const play = useCallback(
    (run: SimulatedReport[]) => {
      stop();
      setRunId((n) => n + 1);
      for (const report of run) {
        timers.current.push(
          setTimeout(() => setState({ fraction: report.fraction, phase: report.phase }), report.at),
        );
      }
    },
    [stop],
  );

  const current = useRef(state);
  current.current = state;

  const set = useCallback(
    (next: { fraction: number; phase: DownloadPhase }) => {
      stop();
      // Only remount when going backwards; forwards keeps the spring.
      if (next.fraction < current.current.fraction) setRunId((n) => n + 1);
      setState(next);
    },
    [stop],
  );

  useEffect(() => stop, [stop]);

  // `runId` remounts the bars so a replay starts from 0 (the real bar never goes back).
  return { ...state, runId, play, set, stop };
}
