import { Label, ProgressBar, Spinner } from "@heroui/react";
import type { ReactNode } from "react";
import {
  type DownloadPhase,
  type MotionPreference,
  milestoneNote,
  type ProgressSize,
  percentOf,
  useDisplayedProgress,
  useMotionPreference,
  valueText,
} from "./shared";
import { TrailArt } from "./TrailArt";

/**
 * Hundreds, tens, units: each digit has its own fixed cell, so a number
 * gaining a digit (9% to 10%) moves nothing. CSS re-centres the group.
 */
const DIGIT_CELLS = [0, 1, 2] as const;

export interface TrailProgressProps {
  /** Latest fraction Chrome reported, 0–1. */
  fraction: number;
  phase: DownloadPhase;
  /** Accessible name of the download, e.g. "Gemini Nano download". */
  label: string;
  size?: ProgressSize;
  /** Force a motion level (previews, tests); defaults to the user's setting. */
  motion?: MotionPreference;
  /** The button for this phase (Download before, Continue when done). */
  action?: ReactNode;
  /** Shown in the live line's place before the download starts. */
  idleNote?: ReactNode;
  /** The live line for this step, when the default download wording doesn't fit. */
  notes?: (phase: DownloadPhase, fraction: number) => string;
  /** The step failed and can be tried again: Eri shows "oops" at the start. */
  failed?: boolean;
  /** What stopped the download. It takes the live line; the box keeps its size. */
  error?: string | null;
}

/**
 * The download as one frameless composition (owner, round 2): Eri's trail,
 * then one slot, then one live line. The slot holds whatever the phase
 * needs, in the same place: the Download button, a spinner while Chrome
 * reports nothing, the percentage, then Continue. Every part has a fixed
 * height and the layers swap by crossfade, so nothing around it moves.
 *
 * The trail sits on a real HeroUI ProgressBar (React Aria semantics). While
 * starting or finishing it is indeterminate, so screen readers hear no fake
 * number. Buttons live outside the bar: a progressbar's children are
 * presentational.
 */
export function TrailProgress({
  fraction,
  phase,
  label,
  size = "m",
  motion: motionOverride,
  action,
  idleNote,
  notes = milestoneNote,
  failed = false,
  error = null,
}: TrailProgressProps) {
  const motion = useMotionPreference(motionOverride);
  const progress = useDisplayedProgress(phase === "done" ? 1 : fraction, motion);
  const percent = phase === "done" ? 100 : percentOf(fraction);
  const waiting = phase === "starting" || phase === "finishing";
  const layer =
    phase === "idle" || phase === "done" || phase === "error"
      ? "action"
      : waiting
        ? "wait"
        : "number";
  const note = notes(phase, fraction);
  return (
    <div className={`dl dl--${size}`} data-motion={motion} data-phase={phase}>
      <ProgressBar
        className="dl__bar"
        data-part="trail"
        isIndeterminate={waiting}
        value={waiting ? undefined : percent}
        valueLabel={valueText(phase, percent)}
      >
        <Label className="sr-only">{label}</Label>
        <div aria-hidden="true" className="dl__art">
          <TrailArt failed={failed} motion={motion} phase={phase} progress={progress} size={size} />
        </div>
      </ProgressBar>
      <div className="dl__slot" data-layer={layer} data-part="slot">
        <span
          aria-hidden="true"
          className="dl__number"
          data-digits={String(percent).length}
          data-on={layer === "number" || undefined}
        >
          {DIGIT_CELLS.map((cell) => (
            <span className="dl__digit" key={cell}>
              {String(percent).padStart(3, " ").charAt(cell).trim()}
            </span>
          ))}
          %
        </span>
        <span aria-hidden="true" className="dl__wait" data-on={layer === "wait" || undefined}>
          <Spinner color="current" size="lg" />
        </span>
        {layer === "action" && action ? (
          <span className="dl__action" key={phase}>
            {action}
          </span>
        ) : null}
      </div>
      <div className="dl__note" data-part="note">
        {phase === "error" ? (
          <p className="dl__note-error" role="alert" title={error ?? undefined}>
            {error}
          </p>
        ) : phase === "idle" ? (
          idleNote
        ) : (
          <p aria-live="polite" key={note}>
            {note}
          </p>
        )}
      </div>
    </div>
  );
}
