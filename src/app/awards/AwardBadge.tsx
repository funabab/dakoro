import type { CSSProperties } from "react";
import { AwardImage } from "../achievements/Badge";
import { BADGE_ART_IDS, type BadgeArtId, type BadgeTier, ONE_OFF_BADGES } from "../badge-art";

export type AwardTier = BadgeTier;

export type Award = {
  /** The progress engine's id; the badge art is keyed by it. */
  id?: string;
  title: string;
  tier: AwardTier;
};

/** An award the user just earned, with the fact that earned it. */
export type EarnedAward = Award & {
  /** The progress engine's id; always set for earned awards. */
  id: string;
  /** What earned it, in a few words: "7 days in a row". */
  detail: string;
};

/** The art has a one-off badge or four tiers, never a mix of the two. */
function artTier(id: BadgeArtId, tier: AwardTier): BadgeTier {
  if (ONE_OFF_BADGES.has(id)) return "one-off";
  return tier === "one-off" ? "bronze" : tier;
}

/**
 * One badge from the approved art (PRD B.10), in the same wrapper the award
 * moment and the dashboard cards position and rotate. The real medallion
 * already carries its rim and ribbon, so the wrapper only sizes it; an id
 * with no art (only defensive callers) leaves the space empty.
 */
export function AwardBadge({ award, size }: { award: Award; size: number }) {
  const id = award.id;
  const known = id !== undefined && (BADGE_ART_IDS as readonly string[]).includes(id);
  return (
    <span
      aria-hidden="true"
      className="award-badge"
      data-tier={award.tier}
      style={{ "--award": `${size}px` } as CSSProperties}
    >
      {known ? (
        <AwardImage id={id} size={size} tier={artTier(id as BadgeArtId, award.tier)} />
      ) : null}
    </span>
  );
}
