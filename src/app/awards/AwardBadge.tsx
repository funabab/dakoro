import { AnchorIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import type { CSSProperties } from "react";

export type AwardTier = "one-off" | "bronze" | "silver" | "gold" | "diamond";

export type Award = {
  /** The progress engine's id; the title is the fallback before #16. */
  id?: string;
  title: string;
  tier: AwardTier;
  icon: IconSvgElement;
};

/** An award the user just earned, with the fact that earned it. */
export type EarnedAward = Award & {
  /** The progress engine's id; always set for earned awards. */
  id: string;
  /** What earned it, in a few words: "7 days in a row". */
  detail: string;
};

/**
 * A stand-in for the generated badge images, drawn to the badge style
 * guide (PRD B.10): a round medallion with a thick rim whose material is
 * the tier, one icon in the centre, the anchor worked into the rim at the
 * bottom, and a ribbon under one-off awards. The title sits under the
 * badge, never in it.
 */
export function AwardBadge({ award, size }: { award: Award; size: number }) {
  return (
    <span
      aria-hidden="true"
      className="award-badge"
      data-tier={award.tier}
      style={{ "--award": `${size}px` } as CSSProperties}
    >
      {award.tier === "one-off" ? <span className="award-badge__ribbon" /> : null}
      <span className="award-badge__rim">
        <span className="award-badge__centre">
          <HugeiconsIcon icon={award.icon} size={Math.round(size * 0.4)} strokeWidth={1.8} />
        </span>
        <span className="award-badge__anchor">
          <HugeiconsIcon icon={AnchorIcon} size={Math.round(size * 0.13)} strokeWidth={2.6} />
        </span>
      </span>
    </span>
  );
}
