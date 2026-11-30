import { type MotionValue, useMotionValue, useMotionValueEvent, useSpring } from "motion/react";
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useReducedMotion } from "~/design-system/motion";

/**
 * Where a model download is. Chrome reports only a 0–1 fraction, so the
 * phases are all we can honestly show besides the percentage:
 * - starting: asked, nothing reported yet (often 0 for a while);
 * - downloading: a fraction above 0;
 * - finishing: the fraction reached 1 but the model isn't available yet;
 * - done: the model is available.
 * Plus `idle`, before the user has pressed Download, and `error` when the
 * download stopped. The error keeps the same slot and live line, so nothing
 * around it moves.
 */
export type DownloadPhase = "idle" | "starting" | "downloading" | "finishing" | "done" | "error";

export type MotionPreference = "full" | "reduced";

/** `m` is the approved size (owner, round 3); `s` is its compact form for phones. */
export type ProgressSize = "s" | "m";

export function useMotionPreference(override?: MotionPreference): MotionPreference {
  const reduced = useReducedMotion();
  return override ?? (reduced ? "reduced" : "full");
}

/**
 * The displayed progress: springs towards each new report (big jumps land
 * quickly, small ones glide), never moves backwards and never moves on its
 * own between reports. Reduced motion jumps straight to the value.
 */
export function useDisplayedProgress(target: number, motion: MotionPreference) {
  const highest = useRef(0);
  highest.current = Math.max(highest.current, Math.min(1, Math.max(0, target)));
  const raw = useMotionValue(highest.current);
  const spring = useSpring(raw, { stiffness: 90, damping: 20, mass: 1, restDelta: 0.0005 });
  useEffect(() => {
    raw.set(highest.current);
    if (motion === "reduced") spring.jump(highest.current);
  });
  return motion === "reduced" ? raw : spring;
}

/** Whether the displayed value is still travelling (Eri hops only then). */
export function useIsMoving(progress: MotionValue<number>) {
  const [moving, setMoving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useMotionValueEvent(progress, "change", () => {
    setMoving(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMoving(false), 140);
  });
  useEffect(() => () => clearTimeout(timer.current), []);
  return moving;
}

export function useElementWidth(ref: RefObject<HTMLElement | null>, fallback = 480) {
  const [width, setWidth] = useState(fallback);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    setWidth(element.clientWidth || fallback);
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.round(entry.contentRect.width));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, fallback]);
  return width;
}

export function percentOf(fraction: number) {
  return Math.floor(Math.min(1, Math.max(0, fraction)) * 100);
}

/** What a screen reader hears as the progress bar's value. */
export function valueText(phase: DownloadPhase, percent: number) {
  if (phase === "idle") return "Not started";
  if (phase === "starting") return "Starting…";
  if (phase === "finishing") return "Finishing up…";
  if (phase === "done") return "Done";
  if (phase === "error") return "Stopped";
  return `${percent}%`;
}

/** The live line: changes only at milestones, never on a timer. */
export function milestoneNote(phase: DownloadPhase, fraction: number) {
  if (phase === "idle" || phase === "error") return "";
  if (phase === "starting") return "Asking Chrome to start the download.";
  if (phase === "finishing") return "Chrome is unpacking it. Nearly ready.";
  if (phase === "done") return "All set. It stays on this computer.";
  const percent = percentOf(fraction);
  if (percent < 25) return "Off it goes. It's a big one, so get comfy.";
  if (percent < 50) return "A quarter in. Good moment for a stretch.";
  if (percent < 75) return "Past halfway. Carry on with your day.";
  return "Nearly there.";
}
