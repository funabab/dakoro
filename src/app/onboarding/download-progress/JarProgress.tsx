import { motion as m, useTransform } from "motion/react";
import { useId } from "react";
import {
  type ConceptArtProps,
  type DownloadProgressProps,
  ProgressShell,
  useDisplayedProgress,
  useIsMoving,
  useMotionPreference,
} from "./shared";

/**
 * Concept C, "Paint jar": a hand-drawn jar fills with plum paint. The
 * surface sloshes when a report pours more in, bubbles rise while it
 * fills, and the lid drops on when Chrome says the model is ready. The
 * percentage is written on the jar's paper label.
 */
export function JarProgress(props: DownloadProgressProps) {
  const motion = useMotionPreference(props.motion);
  const size = props.size ?? "regular";
  const progress = useDisplayedProgress(props.phase === "done" ? 1 : props.fraction, motion);
  return (
    <ProgressShell
      {...props}
      concept="jar"
      motion={motion}
      output={size === "regular" ? "art" : "row"}
      size={size}
    >
      <JarArt motion={motion} phase={props.phase} progress={progress} size={size} />
    </ProgressShell>
  );
}

// Jar geometry in a 160 × 200 box.
const BODY_TOP = 52;
const BODY_BOTTOM = 186;
const JAR =
  "M50 38c-1 6 -2 9 -10 14c-14 9 -22 18 -23 34c-1 24 -1 56 1 78c1 14 9 22 24 23c26 2 52 2 78 0c15 -1 22 -9 23 -23c2 -22 2 -54 1 -78c-1 -16 -9 -25 -23 -34c-8 -5 -9 -8 -10 -14";
const INSIDE =
  "M53 42c-1 5 -4 9 -11 13c-13 8 -19 16 -20 31c-1 24 -1 55 1 76c1 12 7 18 20 19c26 2 51 2 77 0c13 -1 19 -7 20 -19c2 -21 2 -52 1 -76c-1 -15 -7 -23 -20 -31c-7 -4 -10 -8 -11 -13z";

function wave(width: number, amplitude: number, top: number) {
  // Four crests across twice the jar width, so sliding by half loops seamlessly.
  const step = width / 4;
  let d = `M 0 ${top}`;
  for (let i = 0; i < 4; i++) {
    d += ` q ${step / 4} ${-amplitude} ${step / 2} 0 t ${step / 2} 0`;
  }
  return `${d} V 220 H 0 Z`;
}

function JarArt({ progress, phase, motion, size }: ConceptArtProps) {
  const id = useId().replace(/:/g, "");
  const compact = size === "compact";
  const moving = useIsMoving(progress);
  const fill = BODY_BOTTOM - BODY_TOP;
  // Paint level: hidden below the jar's floor at 0, at the rim at 1.
  const level = useTransform(progress, (p) => BODY_BOTTOM + 8 - p * (fill + 6));
  const lidOn = phase === "done";

  return (
    <div
      className="jar"
      data-moving={moving || undefined}
      data-motion={motion}
      style={
        compact
          ? { width: 40, height: 50 }
          : size === "hero"
            ? { width: 232, height: 290 }
            : { width: 160, height: 200 }
      }
    >
      <svg aria-hidden="true" className="jar__svg" viewBox="0 0 160 200">
        <defs>
          <clipPath id={`${id}-inside`}>
            <path d={INSIDE} />
          </clipPath>
          <filter id={`${id}-paint`} x="-10%" y="-10%" width="120%" height="120%">
            <feTurbulence baseFrequency="0.02 0.4" numOctaves="2" seed="7" type="fractalNoise" />
            <feColorMatrix
              result="streaks"
              type="matrix"
              values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 -2.2 1.3"
            />
            <feComposite in="streaks" in2="SourceGraphic" operator="in" result="streakOnPaint" />
            <feComponentTransfer in="streakOnPaint" result="soft">
              <feFuncA slope="0.18" type="linear" />
            </feComponentTransfer>
            <feMerge>
              <feMergeNode in="SourceGraphic" />
              <feMergeNode in="soft" />
            </feMerge>
          </filter>
        </defs>

        {/* Glass. */}
        <path className="jar__glass" d={JAR} />

        <g clipPath={`url(#${id}-inside)`}>
          <m.g style={{ y: level }}>
            <g className="jar__wave jar__wave--back">
              <path d={wave(320, 6, -5)} />
            </g>
            <g className="jar__wave jar__wave--front" filter={`url(#${id}-paint)`}>
              <path d={wave(320, 7, 2)} />
            </g>
            <g className="jar__bubbles">
              <circle cx="52" cy="40" r="3" />
              <circle cx="96" cy="60" r="2.2" />
              <circle cx="118" cy="30" r="2.6" />
            </g>
          </m.g>
        </g>

        {/* Highlight on the glass and the outline on top of the paint. */}
        <path className="jar__shine" d="M30 90c-1 18 -1 40 0 56" />
        <path className="jar__outline" d={JAR} />
        <path className="jar__rim" d="M46 38c22 -3 46 -3 68 0" />

        {/* Drip from the brush while starting. */}
        <g className="jar__drip">
          <path d="M80 6c3 6 5 9 5 12a5 5 0 0 1 -10 0c0 -3 2 -6 5 -12z" />
        </g>

        {/* Lid. */}
        <g className="jar__lid" data-on={lidOn || undefined}>
          <rect height="16" rx="4" width="80" x="40" y="22" />
          <path d="M48 27v6M58 27v6M68 27v6M78 27v6M88 27v6M98 27v6M108 27v6" />
        </g>
      </svg>
    </div>
  );
}
