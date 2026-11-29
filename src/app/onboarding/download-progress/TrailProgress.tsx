import { AnchorIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { motion as m, useMotionValueEvent, useTransform } from "motion/react";
import { useLayoutEffect, useRef, useState } from "react";
import { STICKER_ART } from "../../../landing/sticker-art";
import {
  type ConceptArtProps,
  type DownloadProgressProps,
  ProgressShell,
  useDisplayedProgress,
  useElementWidth,
  useIsMoving,
  useMotionPreference,
} from "./shared";

const MILESTONES = [0.25, 0.5, 0.75] as const;

/**
 * Concept B, "Eri's trail": Eri walks a hand-drawn dotted path, inking it
 * in behind them. Flags pop up at each quarter and the anchor (ìdákọ̀ró,
 * the name's root) waits at the end. Eri hops while a report carries them
 * forward and stands still between reports, so nothing moves on its own.
 */
export function TrailProgress(props: DownloadProgressProps) {
  const motion = useMotionPreference(props.motion);
  const size = props.size ?? "regular";
  const progress = useDisplayedProgress(props.phase === "done" ? 1 : props.fraction, motion);
  return (
    <ProgressShell {...props} concept="trail" motion={motion} size={size}>
      <TrailArt motion={motion} phase={props.phase} progress={progress} size={size} />
    </ProgressShell>
  );
}

function trailPath(width: number, height: number, pad: number, compact: boolean) {
  const x0 = pad;
  const x1 = width - pad;
  const w = x1 - x0;
  const base = compact ? height * 0.72 : height * 0.74;
  const amp = compact ? height * 0.16 : height * 0.2;
  return [
    `M ${x0} ${base}`,
    `C ${x0 + w * 0.12} ${base + amp * 0.2}, ${x0 + w * 0.18} ${base - amp}, ${x0 + w * 0.34} ${base - amp * 0.55}`,
    `S ${x0 + w * 0.52} ${base + amp * 0.7}, ${x0 + w * 0.66} ${base + amp * 0.1}`,
    `S ${x0 + w * 0.86} ${base - amp * 1.1}, ${x1} ${base - amp * 0.4}`,
  ].join(" ");
}

function TrailArt({ progress, phase, motion, size }: ConceptArtProps) {
  const compact = size === "compact";
  const ref = useRef<HTMLDivElement>(null);
  const pathRef = useRef<SVGPathElement>(null);
  const eriRef = useRef<HTMLSpanElement>(null);
  const width = useElementWidth(ref);
  const hero = size === "hero";
  const height = compact ? 56 : hero ? 232 : 128;
  const eriSize = compact ? 36 : hero ? 112 : 64;
  const pad = compact ? 22 : hero ? 48 : 36;
  const d = trailPath(width, height, pad, compact);
  const [points, setPoints] = useState<{ x: number; y: number }[]>([]);
  const [reached, setReached] = useState(0);
  const moving = useIsMoving(progress);
  const dashOffset = useTransform(progress, (p) => 1 - p);

  // Milestone and end positions, measured on the drawn path.
  useLayoutEffect(() => {
    const path = pathRef.current;
    if (!path || !d) return;
    const length = path.getTotalLength();
    setPoints(
      [...MILESTONES, 1].map((t) => {
        const point = path.getPointAtLength(t * length);
        return { x: point.x, y: point.y };
      }),
    );
  }, [d]);

  // Eri rides the path; updated outside React for smoothness.
  const place = (p: number) => {
    const path = pathRef.current;
    const eri = eriRef.current;
    if (!path || !eri) return;
    const length = path.getTotalLength();
    // Eri stops just short of the anchor, so the anchor stays visible.
    const stop = Math.max(0, length - (compact ? 22 : hero ? 60 : 34));
    const point = path.getPointAtLength(Math.min(1, p) * stop);
    eri.style.translate = `${point.x - eriSize / 2}px ${point.y - eriSize * 0.9}px`;
  };
  useMotionValueEvent(progress, "change", (p) => {
    place(p);
    const count = MILESTONES.filter((t) => p >= t).length + (p >= 0.999 ? 1 : 0);
    setReached((current) => (current === count ? current : count));
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-place Eri when the path is redrawn (resize).
  useLayoutEffect(() => {
    place(progress.get());
    const p = progress.get();
    setReached(MILESTONES.filter((t) => p >= t).length + (p >= 0.999 ? 1 : 0));
  }, [d]);

  const pose =
    phase === "done"
      ? "cheer"
      : phase === "idle"
        ? "wave"
        : phase === "starting" || phase === "finishing"
          ? "think"
          : "point";

  return (
    <div
      className="trail"
      data-moving={moving || undefined}
      data-motion={motion}
      ref={ref}
      style={{ height }}
    >
      <svg aria-hidden="true" className="trail__svg" height={height} width={width}>
        <path className="trail__todo" d={d} />
        <m.path
          className="trail__done-ink"
          d={d}
          pathLength={1}
          strokeDasharray="1 1"
          style={{ strokeDashoffset: dashOffset }}
        />
        <m.path
          className="trail__done"
          d={d}
          pathLength={1}
          ref={pathRef}
          strokeDasharray="1 1"
          style={{ strokeDashoffset: dashOffset }}
        />
      </svg>
      {points.slice(0, MILESTONES.length).map((point, i) => (
        <span
          className="trail__flag"
          data-reached={reached > i || undefined}
          key={MILESTONES[i]}
          style={{ left: point.x, top: point.y }}
        >
          <svg
            aria-hidden="true"
            height={compact ? 16 : hero ? 42 : 26}
            viewBox="0 0 20 26"
            width={compact ? 12 : hero ? 32 : 20}
          >
            <path className="trail__pole" d="M3 25V3" />
            <path
              className="trail__pennant"
              d="M4 3.5c4 -1.2 7 1.6 13 0.4l-2.2 4.6 2.2 4.4c-6 1.2 -9 -1.6 -13 -0.4z"
            />
          </svg>
        </span>
      ))}
      {points[MILESTONES.length] ? (
        <span
          className="trail__anchor"
          data-reached={reached > MILESTONES.length || undefined}
          style={{ left: points[MILESTONES.length]?.x, top: points[MILESTONES.length]?.y }}
        >
          <HugeiconsIcon icon={AnchorIcon} size={compact ? 14 : hero ? 30 : 20} strokeWidth={2.2} />
        </span>
      ) : null}
      <span className="trail__eri" ref={eriRef} style={{ width: eriSize, height: eriSize }}>
        <span className="trail__eri-body">
          {(["wave", "think", "point", "cheer"] as const).map((name) => {
            const art = STICKER_ART[`eri-${name}`];
            return (
              <img
                alt=""
                data-active={pose === name || undefined}
                decoding="async"
                draggable={false}
                height={eriSize}
                key={name}
                sizes={`${eriSize}px`}
                src={art.src}
                srcSet={art.webpSrcset}
                width={eriSize}
              />
            );
          })}
        </span>
      </span>
    </div>
  );
}
