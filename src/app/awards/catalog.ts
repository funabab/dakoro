import type { AwardDefinition } from "~/lib/progress/catalog";
import { awardById } from "~/lib/progress/catalog";
import { TIERS, type Tier } from "~/lib/progress/types";
import type { EarnedAward } from "./AwardBadge";

/**
 * The award UI's side of the catalog: the few words that say what earned a
 * one-off. Ids, titles and thresholds come from the progress catalog, so the
 * logic owns them; the badge art comes from `badge-art.ts`, also keyed by the
 * same id. This file only supplies the copy the cards have room for.
 */
const ONE_OFF_DETAILS: Record<string, string> = {
  "first-anchor": "Your first session",
  "meet-buddy": "You named yourself or Buddy",
  "game-plan": "You planned before starting",
  "screen-time": "Your first on-screen session",
  "off-the-grid": "Your first offline session",
  "creature-of-habit": "Your first routine",
  "safe-harbour": "Signed in with Google",
  "early-bird": "Started before 7 am",
  "night-owl": "Started after 10 pm",
  "long-haul": "A session of 60 minutes",
  marathon: "A session of 2 hours",
};

const FALLBACK_DETAIL = "Earned";

function count(value: number, unit: readonly [string, string] | undefined): string {
  if (!unit) return String(value);
  return `${value.toLocaleString("en")} ${value === 1 ? unit[0] : unit[1]}`;
}

/** What earned the award: the tier's threshold, its steps, or its one-off fact. */
function detailFor(def: AwardDefinition | undefined, tier: Tier | null): string {
  if (!def) return FALLBACK_DETAIL;
  if (def.tiers) {
    const index = tier ? TIERS.indexOf(tier) : 0;
    return count(def.tiers[Math.max(0, index)] ?? 0, def.unit);
  }
  if (def.steps) return count(def.steps, def.unit);
  return ONE_OFF_DETAILS[def.id] ?? FALLBACK_DETAIL;
}

/**
 * One award as the end moment and the dashboard cards show it. The
 * progress API reports the id and the tier reached; the title and the fact
 * come from the catalogs, and the badge art from `badge-art.ts`.
 */
export function earnedAward(awardId: string, tier: Tier | null, title?: string): EarnedAward {
  const def = awardById(awardId);
  const badgeTier: EarnedAward["tier"] = tier ?? "one-off";
  return {
    id: awardId,
    title: def?.title ?? title ?? "Achievement",
    tier: badgeTier,
    detail: detailFor(def, tier),
  };
}
