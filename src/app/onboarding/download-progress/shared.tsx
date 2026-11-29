import { Label, ProgressBar } from "@heroui/react";
import {
  type MotionValue,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useSpring,
} from "motion/react";
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

/**
 * Where a model download is. Chrome reports only a 0–1 fraction, so the
 * phases are all we can honestly show besides the percentage:
 * - starting: asked, nothing reported yet (often 0 for a while);
 * - downloading: a fraction above 0;
 * - finishing: the fraction reached 1 but the model isn't available yet;
 * - done: the model is available.
 * Plus `idle`, before the user has pressed Download.
 */
export type DownloadPhase = "idle" | "starting" | "downloading" | "finishing" | "done";

export type MotionPreference = "full" | "reduced";

export type ProgressSize = "hero" | "regular" | "compact";

export interface DownloadProgressProps {
  /** Latest fraction Chrome reported, 0–1. */
  fraction: number;
  phase: DownloadPhase;
  /** Visible name of the download, e.g. "Gemini Nano". */
  label: string;
  /**
   * `hero` when the progress is the whole stage (the Gemini Nano step),
   * `regular` inside a card, `compact` for the 66 MB voice model's row.
   */
  size?: ProgressSize;
  /** Force a motion level (previews); defaults to the user's setting. */
  motion?: MotionPreference;
  /** Show the light milestone line under the art (not in the compact row). */
  showNote?: boolean;
}

export interface ConceptArtProps {
  progress: MotionValue<number>;
  phase: DownloadPhase;
  motion: MotionPreference;
  size: ProgressSize;
}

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

/** Whether the displayed value is still travelling (for walk/hop/wet looks). */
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

const OUTPUT: Record<DownloadPhase, (percent: number) => string> = {
  idle: () => "Not started",
  starting: () => "Starting…",
  downloading: (percent) => `${percent}%`,
  finishing: () => "Finishing up…",
  done: () => "Done",
};

/** Light lines that change only at milestones, never on a timer. */
export function milestoneNote(phase: DownloadPhase, fraction: number) {
  if (phase === "idle") return "Ready when you are.";
  if (phase === "starting") return "Asking Chrome to start the download.";
  if (phase === "finishing") return "Chrome is unpacking it. Nearly ready.";
  if (phase === "done") return "All set, and it stays on this computer.";
  const percent = percentOf(fraction);
  if (percent < 25) return "Off it goes. It's a big one, so get comfy.";
  if (percent < 50) return "A quarter in. Good moment for a stretch.";
  if (percent < 75) return "Past halfway. Carry on with your day.";
  return "Nearly there.";
}

/**
 * The accessible shell every concept sits on: a real HeroUI ProgressBar
 * (React Aria semantics: role, value, value text, label). While starting or
 * finishing it is indeterminate, so screen readers hear no fake number.
 */
export function ProgressShell({
  concept,
  fraction,
  phase,
  label,
  size,
  motion,
  showNote,
  output,
  children,
}: Omit<DownloadProgressProps, "motion" | "size"> & {
  concept: string;
  size: ProgressSize;
  motion: MotionPreference;
  /** Where the output sits; defaults to the label row. */
  output?: "row" | "art";
  children: ReactNode;
}) {
  const percent = phase === "done" ? 100 : percentOf(fraction);
  const indeterminate = phase === "starting" || phase === "finishing";
  const note = showNote && size !== "compact" ? milestoneNote(phase, fraction) : null;
  return (
    <div className={`dl dl--${concept} dl--${size}`} data-motion={motion} data-phase={phase}>
      <ProgressBar
        className="dl__bar"
        isIndeterminate={indeterminate}
        value={indeterminate ? undefined : percent}
        valueLabel={
          phase === "done" || phase === "idle" || indeterminate ? OUTPUT[phase](percent) : undefined
        }
      >
        <Label className="dl__label">{label}</Label>
        <ProgressBar.Output className="dl__output" data-place={output ?? "row"}>
          {OUTPUT[phase](percent)}
        </ProgressBar.Output>
        <div aria-hidden="true" className="dl__art">
          {children}
        </div>
      </ProgressBar>
      {note ? (
        <p aria-live="polite" className="dl__note" key={note}>
          {note}
        </p>
      ) : null}
    </div>
  );
}
