import { motion as m, useTransform } from "motion/react";
import { useId, useRef } from "react";
import {
  type ConceptArtProps,
  type DownloadProgressProps,
  ProgressShell,
  useDisplayedProgress,
  useElementWidth,
  useIsMoving,
  useMotionPreference,
} from "./shared";

/**
 * Concept A, "Brushstroke": a plum stroke paints itself across a paper
 * strip. Bristle streaks run through the paint, the wet leading edge is
 * dithered, and the stroke dries with a sheen at the end. Starting shows
 * the brush testing three dabs.
 */
export function BrushstrokeProgress(props: DownloadProgressProps) {
  const motion = useMotionPreference(props.motion);
  const size = props.size ?? "regular";
  const progress = useDisplayedProgress(props.phase === "done" ? 1 : props.fraction, motion);
  return (
    <ProgressShell {...props} concept="brush" motion={motion} size={size}>
      <BrushArt motion={motion} phase={props.phase} progress={progress} size={size} />
    </ProgressShell>
  );
}

function BrushArt({ progress, phase, size }: ConceptArtProps) {
  const id = useId().replace(/:/g, "");
  const ref = useRef<HTMLDivElement>(null);
  const width = useElementWidth(ref);
  const height = size === "hero" ? 148 : size === "regular" ? 72 : 36;
  const pad = size === "hero" ? 24 : size === "regular" ? 14 : 8;
  const bandTop = height * 0.18;
  const bandHeight = height * 0.64;
  const span = Math.max(0, width - pad * 2);
  const reveal = useTransform(progress, (p) => pad + p * span);
  const edgeX = useTransform(progress, (p) => pad + p * span - 3);
  const edgeOpacity = useTransform(progress, (p) => (p > 0.004 && p < 0.996 ? 1 : 0));
  const moving = useIsMoving(progress);

  return (
    <div className="brush" data-moving={moving || undefined} ref={ref} style={{ height }}>
      <svg aria-hidden="true" className="brush__svg" height={height} width={width}>
        <defs>
          {/* Rough, slightly torn edges for everything painted. */}
          <filter height="160%" id={`${id}-rough`} width="110%" x="-5%" y="-30%">
            <feTurbulence baseFrequency="0.03 0.06" numOctaves="3" seed="4" type="fractalNoise" />
            <feDisplacementMap
              in="SourceGraphic"
              result="rough"
              scale={size === "hero" ? 18 : size === "regular" ? 11 : 6}
              xChannelSelector="R"
              yChannelSelector="G"
            />
            {/* Bristle streaks: stretched noise, lighter lines through the paint. */}
            <feTurbulence
              baseFrequency="0.0025 0.16"
              numOctaves="3"
              result="streaks"
              seed="11"
              type="fractalNoise"
            />
            <feColorMatrix
              in="streaks"
              result="streakMask"
              type="matrix"
              values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 -3 1.7"
            />
            <feComposite in="streakMask" in2="rough" operator="in" result="streakOnPaint" />
            <feComponentTransfer in="streakOnPaint" result="streakSoft">
              <feFuncA slope="0.16" type="linear" />
            </feComponentTransfer>
            <feMerge>
              <feMergeNode in="rough" />
              <feMergeNode in="streakSoft" />
            </feMerge>
          </filter>
          <pattern height="4" id={`${id}-dither`} patternUnits="userSpaceOnUse" width="4">
            <rect className="brush__ink" height="2" width="2" />
            <rect className="brush__ink" height="2" width="2" x="2" y="2" />
          </pattern>
          <linearGradient id={`${id}-fade`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#fff" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          <mask id={`${id}-edge-mask`} maskContentUnits="objectBoundingBox">
            <rect fill={`url(#${id}-fade)`} height="1" width="1" />
          </mask>
          <clipPath id={`${id}-clip`}>
            <m.rect height={height} width={reveal} x="0" y="0" />
          </clipPath>
        </defs>

        {/* The pencil guide still to paint. */}
        <line className="brush__guide" x1={pad} x2={width - pad} y1={height / 2} y2={height / 2} />

        {phase === "starting" ? (
          <g className="brush__dabs" filter={`url(#${id}-rough)`}>
            {[0, 1, 2].map((i) => (
              <ellipse
                className="brush__dab brush__paint"
                cx={pad + bandHeight * 0.55 + i * bandHeight * 0.9}
                cy={height / 2}
                key={i}
                rx={bandHeight * 0.38}
                ry={bandHeight * 0.34}
                style={{ animationDelay: `${i * 180}ms` }}
              />
            ))}
          </g>
        ) : (
          <g filter={`url(#${id}-rough)`}>
            <g clipPath={`url(#${id}-clip)`}>
              {/* Main stroke plus two thinner passes: the dry-brush edges. */}
              <rect
                className="brush__paint"
                height={bandHeight}
                rx={bandHeight * 0.42}
                width={span}
                x={pad}
                y={bandTop}
              />
              <rect
                className="brush__paint brush__pass"
                height={bandHeight * 0.3}
                rx={bandHeight * 0.15}
                width={span - bandHeight * 0.6}
                x={pad + bandHeight * 0.5}
                y={bandTop - bandHeight * 0.1}
              />
              <rect
                className="brush__paint brush__pass brush__pass--low"
                height={bandHeight * 0.26}
                rx={bandHeight * 0.13}
                width={span - bandHeight}
                x={pad + bandHeight * 0.9}
                y={bandTop + bandHeight * 0.84}
              />
              {/* Wet sheen sweeping across the paint. */}
              <rect
                className="brush__sheen"
                height={bandHeight}
                width={span * 0.1}
                x={pad}
                y={bandTop}
              />
            </g>
            <m.rect
              className="brush__edge"
              fill={`url(#${id}-dither)`}
              height={bandHeight}
              mask={`url(#${id}-edge-mask)`}
              style={{ opacity: edgeOpacity }}
              width={size === "hero" ? 36 : size === "regular" ? 22 : 12}
              x={edgeX}
              y={bandTop}
            />
          </g>
        )}
      </svg>
    </div>
  );
}
