import {
  type AwardDefinition,
  type AwardHistory,
  type AwardView,
  TIER_LABEL,
  TIERS,
  type Tier,
  tierRank,
} from "~/lib/progress";

/**
 * The Achievements screen's view of one award. Everything comes from the
 * progress engine's `AwardView` and its award history; this file only turns
 * those numbers into the words the shelf and the ladder show.
 */

export interface NextStep {
  /** How far along, 0 to 1. */
  fraction: number;
  /** "61 of 100 sessions" */
  label: string;
  /** "39 more for Gold" */
  left: string;
  /** The tier being worked towards, for tiered awards. */
  tier?: Tier;
}

function count(def: AwardDefinition, value: number) {
  const unit = def.unit ?? ["", ""];
  return `${value.toLocaleString("en")} ${value === 1 ? unit[0] : unit[1]}`.trim();
}

/**
 * What is left to earn, where it can be counted: the next tier of a tiered
 * award, or the steps of a one-off one. `undefined` when the award is
 * complete or can't be counted (most one-off awards).
 */
export function nextStep(view: AwardView, def: AwardDefinition): NextStep | undefined {
  if (view.steps !== null) {
    if (view.earned) return undefined;
    const target = view.steps;
    const shown = Math.min(view.progress, target);
    return {
      fraction: target === 0 ? 0 : shown / target,
      label: `${shown} of ${count(def, target)}`,
      left: `${target - shown} to go`,
    };
  }
  if (!def.tiers) return undefined;
  if (view.rank >= TIERS.length || view.target === null) return undefined;
  const tier = TIERS[view.rank];
  const target = view.target;
  if (!tier) return undefined;
  const shown = Math.min(view.progress, target);
  return {
    fraction: target === 0 ? 0 : shown / target,
    label: `${shown.toLocaleString("en")} of ${count(def, target)}`,
    left: `${(target - shown).toLocaleString("en")} more for ${TIER_LABEL[tier]}`,
    tier,
  };
}

/** "5 sessions", for a tier in the ladder. */
export function tierNeeds(def: AwardDefinition, index: number) {
  const target = def.tiers?.[index];
  return target === undefined ? "" : count(def, target);
}

const DAY = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** "28 Nov 2026", from a day key. */
export function formatDay(day: string) {
  return DAY.format(new Date(`${day}T00:00:00Z`));
}

/** The day a tier was reached, or a one-off award was earned. */
export function earnedDay(history: AwardHistory["items"], awardId: string, tier: Tier | null) {
  return history.find((item) => item.awardId === awardId && item.tier === tier)?.day;
}

/**
 * The day the ladder marks a tier, by index. The engine logs only the tier an
 * evaluation reached, so when it skipped tiers the earliest entry above them
 * is the day they were passed: bronze shows gold's day when an award went
 * straight to gold.
 */
export function tierDay(history: AwardHistory["items"], awardId: string, index: number) {
  const entries = history.filter((item) => item.awardId === awardId && item.tier !== null);
  const exact = entries.find((item) => item.tier === TIERS[index]);
  if (exact) return exact.day;
  return entries
    .filter((item) => item.tier !== null && tierRank(item.tier) > index)
    .reduce<string | undefined>(
      (earliest, item) => (earliest === undefined || item.day < earliest ? item.day : earliest),
      undefined,
    );
}

/** The one quiet line under a title: where the award stands. */
export function standing(view: AwardView, def: AwardDefinition, day?: string) {
  if (def.tiers) {
    if (!view.earned || !view.tier) return "Not earned yet";
    return view.target === null ? "Diamond, the top tier" : TIER_LABEL[view.tier];
  }
  return view.earned ? (day ? `Earned ${formatDay(day)}` : "Earned") : "Not earned yet";
}

/** What a screen reader hears for one award. */
export function spoken(
  view: AwardView,
  def: AwardDefinition,
  step: NextStep | undefined,
  day: string | undefined,
  fresh: boolean,
) {
  return [fresh ? "New" : "", def.title, standing(view, def, day), step?.label ?? ""]
    .filter(Boolean)
    .join(", ");
}

/** How many awards are earned at any level, for the page heading. */
export function countEarned(awards: readonly AwardView[]) {
  return awards.filter((award) => award.earned).length;
}
