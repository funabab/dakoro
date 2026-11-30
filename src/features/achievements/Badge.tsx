import type { CSSProperties } from "react";
import {
  BADGE_ICONS,
  type BadgeArtId,
  type BadgeTier,
  badgeArt,
  ONE_OFF_BADGES,
} from "../awards/badge-art";

/**
 * One composed badge, from the approved art (PRD B.10). Decorative: the
 * button, heading or row beside it carries the award's name. The same image
 * is greyed by CSS when the award is locked; no separate locked art ships.
 */
export function AwardImage({
  id,
  tier,
  size,
  locked,
  className,
}: {
  id: string;
  tier: BadgeTier;
  /** Width and height in CSS pixels, 40 to 128 on the shelf. */
  size: number;
  locked?: boolean;
  className?: string;
}) {
  const art = badgeArt(id, tier);
  return (
    <span
      aria-hidden="true"
      className={className ? `award-art ${className}` : "award-art"}
      data-locked={locked || undefined}
      style={{ "--award-size": `${size}px` } as CSSProperties}
    >
      <picture>
        <source sizes={`${size}px`} srcSet={art.avifSrcset} type="image/avif" />
        <source sizes={`${size}px`} srcSet={art.webpSrcset} type="image/webp" />
        <img
          alt=""
          decoding="async"
          draggable={false}
          height={art.height}
          loading="lazy"
          src={art.src}
          width={art.width}
        />
      </picture>
    </span>
  );
}

/** An award's centre icon alone, for a log row. Unknown ids draw nothing. */
export function AwardIcon({ id, size = 24 }: { id: string; size?: number }) {
  const art = BADGE_ICONS[id as BadgeArtId];
  if (!art) return null;
  return (
    <picture>
      <source sizes={`${size}px`} srcSet={art.avifSrcset} type="image/avif" />
      <source sizes={`${size}px`} srcSet={art.webpSrcset} type="image/webp" />
      <img
        alt=""
        aria-hidden="true"
        decoding="async"
        draggable={false}
        height={size}
        src={art.src}
        width={size}
      />
    </picture>
  );
}

/** The badge tier an award uses, from its id (one-off or bronze and up). */
export function tierForBadge(id: string, tier: BadgeTier | null): BadgeTier {
  return tier ?? (ONE_OFF_BADGES.has(id as BadgeArtId) ? "one-off" : "bronze");
}
