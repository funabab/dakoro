import { type CSSProperties, useState } from "react";
import { STICKER_ART } from "../landing/sticker-art";
import { ERI_ART } from "./eri-art";

/**
 * `wave`, `think`, `cheer` and `oops` come from the app's own pose set
 * (`src/assets/eri/`). `sleep` and `point` have not been redrawn yet, so
 * they still use the landing stickers.
 */
const POSE_ART = {
  wave: ERI_ART["eri-wave"],
  think: ERI_ART["eri-think"],
  cheer: ERI_ART["eri-cheer"],
  oops: ERI_ART["eri-oops"],
  sleep: STICKER_ART["eri-sleep"],
  point: STICKER_ART["eri-point"],
} as const;

/** `oops` is for things that went wrong. */
export type EriPose = "wave" | "think" | "sleep" | "cheer" | "point" | "oops";

/**
 * Eri, Dakoro's mascot, as a painted sticker. Decorative: it never carries
 * information a screen reader needs, so the image has empty alt text.
 * Idles with a slow bob and wiggles when hovered or tapped (both off under
 * reduced motion). Eri is the brand face, never Buddy.
 */
export function Eri({
  pose,
  size,
  className,
  flip = false,
}: {
  pose: EriPose;
  /** Rendered width and height in CSS pixels. */
  size: number;
  className?: string;
  /** Mirror the sticker so Eri faces the other way. */
  flip?: boolean;
}) {
  const art = POSE_ART[pose];
  const [wiggle, setWiggle] = useState(0);
  return (
    <span
      aria-hidden="true"
      className={["app-eri", className].filter(Boolean).join(" ")}
      data-flip={flip || undefined}
      onAnimationEnd={(event) => {
        if (event.animationName === "app-eri-wiggle") setWiggle(0);
      }}
      onPointerDown={() => setWiggle((n) => n + 1)}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") setWiggle((n) => n + 1);
      }}
      style={{ "--eri-size": `${size}px` } as CSSProperties}
    >
      <picture>
        {"avifSrcset" in art ? (
          <source sizes={`${size}px`} srcSet={art.avifSrcset} type="image/avif" />
        ) : null}
        <img
          alt=""
          className="app-eri__img"
          data-wiggle={wiggle > 0 || undefined}
          decoding="async"
          draggable={false}
          height={size}
          key={wiggle}
          sizes={`${size}px`}
          src={art.src}
          srcSet={art.webpSrcset}
          width={size}
        />
      </picture>
    </span>
  );
}
