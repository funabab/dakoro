import { AnchorIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { type MotionValue, motion as m, useMotionValueEvent, useTransform } from "motion/react";
import { useLayoutEffect, useRef, useState } from "react";
import type { DecorativeArtEntry } from "../../../landing/art";
import { STICKER_ART } from "../../../landing/sticker-art";
import { ERI_ART, type EriArtEntry } from "../../eri-art";
import {
  type DownloadPhase,
  type MotionPreference,
  type ProgressSize,
  useElementWidth,
  useIsMoving,
} from "./shared";

const MILESTONES = [0.25, 0.5, 0.75] as const;

/** Per-size measurements, in CSS pixels. The trail's height never changes with the phase. */
const SIZES = {
  s: { height: 116, eri: 64, pad: 30, stop: 32, flag: [18, 23], anchor: 18 },
  m: { height: 144, eri: 80, pad: 36, stop: 40, flag: [22, 29], anchor: 22 },
} as const;

/**
 * Every pose Eri can take on the trail, stacked in one box; one shows at a
 * time. The start and end keep the landing stickers, which match the new
 * set in scale and baseline. The walk has two frames.
 */
const POSES: readonly {
  name: "wave" | "think" | "walk" | "cheer" | "oops";
  art: DecorativeArtEntry | EriArtEntry;
  frame?: "a" | "b";
}[] = [
  { name: "wave", art: STICKER_ART["eri-wave"] },
  { name: "think", art: STICKER_ART["eri-think"] },
  { name: "walk", art: ERI_ART["eri-walk-a"], frame: "a" },
  { name: "walk", art: ERI_ART["eri-walk-b"], frame: "b" },
  { name: "cheer", art: STICKER_ART["eri-cheer"] },
  { name: "oops", art: ERI_ART["eri-oops"] },
];

function trailPath(width: number, height: number, pad: number) {
  const x0 = pad;
  const x1 = width - pad;
  const w = x1 - x0;
  const base = height * 0.76;
  const amp = height * 0.17;
  return [
    `M ${x0} ${base}`,
    `C ${x0 + w * 0.12} ${base + amp * 0.2}, ${x0 + w * 0.18} ${base - amp}, ${x0 + w * 0.34} ${base - amp * 0.55}`,
    `S ${x0 + w * 0.52} ${base + amp * 0.7}, ${x0 + w * 0.66} ${base + amp * 0.1}`,
    `S ${x0 + w * 0.86} ${base - amp * 1.1}, ${x1} ${base - amp * 0.4}`,
  ].join(" ");
}

/**
 * Eri's trail: Eri walks a hand-drawn dotted path, inking it in behind
 * them. Flags pop up at each quarter and the anchor (ìdákọ̀ró, the name's
 * root) waits at the end. Eri hops while a report carries them forward and
 * stands still between reports, so nothing moves on its own.
 *
 * Eri waves before the start, thinks while Chrome reports nothing, walks
 * while downloading and cheers at the end. The walk is two frames that
 * share a baseline: CSS swaps them once per hop, on the landing, and
 * reduced motion shows the first frame only. `failed` shows the "oops"
 * pose in place of the wave.
 */
export function TrailArt({
  progress,
  phase,
  motion,
  size,
  failed = false,
}: {
  progress: MotionValue<number>;
  phase: DownloadPhase;
  motion: MotionPreference;
  size: ProgressSize;
  /** The step went wrong and is waiting to be tried again (phase `idle`). */
  failed?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const pathRef = useRef<SVGPathElement>(null);
  const eriRef = useRef<HTMLSpanElement>(null);
  const width = useElementWidth(ref);
  const dims = SIZES[size];
  const d = trailPath(width, dims.height, dims.pad);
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
    const stop = Math.max(0, length - dims.stop);
    const point = path.getPointAtLength(Math.min(1, p) * stop);
    eri.style.translate = `${point.x - dims.eri / 2}px ${point.y - dims.eri * 0.9}px`;
  };
  const countReached = (p: number) =>
    MILESTONES.filter((t) => p >= t).length + (p >= 0.999 ? 1 : 0);
  useMotionValueEvent(progress, "change", (p) => {
    place(p);
    const count = countReached(p);
    setReached((current) => (current === count ? current : count));
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-place Eri when the path is redrawn (resize).
  useLayoutEffect(() => {
    place(progress.get());
    setReached(countReached(progress.get()));
  }, [d]);

  // Eri walks the last stretch too, and cheers on arriving.
  const pose =
    phase === "done"
      ? moving && motion === "full"
        ? "walk"
        : "cheer"
      : phase === "idle"
        ? failed
          ? "oops"
          : "wave"
        : phase === "starting" || phase === "finishing"
          ? "think"
          : "walk";
  const end = points[MILESTONES.length];

  return (
    <div
      className="trail"
      data-moving={moving || undefined}
      data-motion={motion}
      ref={ref}
      style={{ height: dims.height }}
    >
      <svg aria-hidden="true" className="trail__svg" height={dims.height} width={width}>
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
          <svg aria-hidden="true" height={dims.flag[1]} viewBox="0 0 20 26" width={dims.flag[0]}>
            <path className="trail__pole" d="M3 25V3" />
            <path
              className="trail__pennant"
              d="M4 3.5c4 -1.2 7 1.6 13 0.4l-2.2 4.6 2.2 4.4c-6 1.2 -9 -1.6 -13 -0.4z"
            />
          </svg>
        </span>
      ))}
      {end ? (
        <span
          className="trail__anchor"
          data-reached={reached > MILESTONES.length || undefined}
          style={{ left: end.x, top: end.y }}
        >
          <HugeiconsIcon icon={AnchorIcon} size={dims.anchor} strokeWidth={2.2} />
        </span>
      ) : null}
      <span className="trail__eri" ref={eriRef} style={{ width: dims.eri, height: dims.eri }}>
        <span className="trail__eri-body">
          {POSES.map(({ name, art, frame }) => (
            <picture data-active={pose === name || undefined} data-frame={frame} key={art.id}>
              {"avifSrcset" in art ? (
                <source sizes={`${dims.eri}px`} srcSet={art.avifSrcset} type="image/avif" />
              ) : null}
              <img
                alt=""
                decoding="async"
                draggable={false}
                height={dims.eri}
                sizes={`${dims.eri}px`}
                src={art.src}
                srcSet={art.webpSrcset}
                width={dims.eri}
              />
            </picture>
          ))}
        </span>
      </span>
    </div>
  );
}
