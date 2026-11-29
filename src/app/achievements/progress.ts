import type { AwardTier } from "../awards/AwardBadge";
import { type AwardDef, TIER_LABEL, TIERS, type Tier } from "./catalog";

/**
 * Where the user stands on one award. Everything here is worked out from
 * the activity log (PRD Appendix B); nothing is tracked separately.
 */
export interface AwardState {
  /** The running count for an award that has one. */
  value?: number;
  /** One-off awards: the day it was earned, as an ISO date. */
  earned?: string;
  /** Tiered awards: the day each tier was reached, bronze first. */
  reached?: readonly string[];
}

export type AwardStates = Readonly<Record<string, AwardState | undefined>>;

/** The tier reached so far, or `undefined` before bronze. */
export function tierOf(state: AwardState | undefined): Tier | undefined {
  const count = state?.reached?.length ?? 0;
  return count > 0 ? TIERS[Math.min(count, TIERS.length) - 1] : undefined;
}

export function isEarned(def: AwardDef, state: AwardState | undefined) {
  return def.tiers ? Boolean(tierOf(state)) : Boolean(state?.earned);
}

/** The rim the badge is drawn with: the tier reached, or the first one while locked. */
export function badgeTier(def: AwardDef, state: AwardState | undefined): AwardTier {
  if (!def.tiers) return "one-off";
  return tierOf(state) ?? "bronze";
}

function count(def: AwardDef, value: number) {
  const unit = def.unit ?? ["", ""];
  return `${value.toLocaleString("en")} ${value === 1 ? unit[0] : unit[1]}`.trim();
}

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

/**
 * What is left to earn, where it can be counted: the next tier of a
 * tiered award, or the steps of a one-off one. `undefined` when the award
 * is complete or can't be counted (most one-off awards).
 */
export function nextStep(def: AwardDef, state: AwardState | undefined): NextStep | undefined {
  const value = state?.value ?? 0;
  if (def.tiers) {
    const reached = state?.reached?.length ?? 0;
    const target = def.tiers[reached];
    const tier = TIERS[reached];
    if (target === undefined || tier === undefined) return undefined;
    const shown = Math.min(value, target);
    return {
      fraction: shown / target,
      label: `${shown.toLocaleString("en")} of ${count(def, target)}`,
      left: `${(target - shown).toLocaleString("en")} more for ${TIER_LABEL[tier]}`,
      tier,
    };
  }
  if (def.steps && !state?.earned) {
    const shown = Math.min(value, def.steps);
    return {
      fraction: shown / def.steps,
      label: `${shown} of ${count(def, def.steps)}`,
      left: `${def.steps - shown} to go`,
    };
  }
  return undefined;
}

/** "5 sessions", for a tier in the ladder. */
export function tierNeeds(def: AwardDef, index: number) {
  const target = def.tiers?.[index];
  return target === undefined ? "" : count(def, target);
}

const DAY = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** "28 Nov 2026", from an ISO date. */
export function formatDay(iso: string) {
  return DAY.format(new Date(`${iso}T00:00:00Z`));
}

/** How many awards are earned at any level, for the page heading. */
export function countEarned(defs: readonly AwardDef[], states: AwardStates) {
  return defs.filter((def) => isEarned(def, states[def.id])).length;
}
