/**
 * Every achievement in PRD Appendix B, in the order of its tables.
 *
 * The ids, titles, sets and tier thresholds are the approved catalog from
 * `design/onboarding-slice` (`src/app/achievements/catalog.ts`). That file
 * carries the badge icons and the UI text; this one carries only what the
 * awards engine counts, so logic never imports React and icons. A test pins
 * the ids and thresholds, and the report asks the two catalogs to be merged
 * into one when the achievements UI lands (TECH-STACK 8.2).
 */

import type { Tier } from "./types";

export const AWARD_SETS = [
  { id: "start", label: "Getting started" },
  { id: "sessions", label: "Sessions" },
  { id: "streaks", label: "Streaks and check-ins" },
  { id: "routines", label: "Routines" },
  { id: "focus", label: "Modes and focus" },
  { id: "time", label: "Time of day and long sessions" },
  { id: "collector", label: "Collector" },
] as const;

export type AwardSet = (typeof AWARD_SETS)[number]["id"];

export interface AwardDefinition {
  id: string;
  title: string;
  set: AwardSet;
  /** Tiered awards: what bronze, silver, gold and diamond need. */
  tiers?: readonly [number, number, number, number];
  /** What is counted, for "2 of 3 modes" style progress. */
  unit?: readonly [one: string, many: string];
  /** A one-off award earned in countable steps (Try Them All: 3 modes). */
  steps?: number;
}

const sessions = ["session", "sessions"] as const;

export const AWARDS: readonly AwardDefinition[] = [
  // B.2 Getting started (one-off)
  { id: "first-anchor", title: "First Anchor", set: "start", unit: sessions },
  { id: "meet-buddy", title: "Meet Buddy", set: "start", unit: sessions },
  { id: "game-plan", title: "Game Plan", set: "start", unit: sessions },
  { id: "screen-time", title: "Screen Time, Well Spent", set: "start", unit: sessions },
  { id: "off-the-grid", title: "Off the Grid", set: "start", unit: sessions },
  {
    id: "creature-of-habit",
    title: "Creature of Habit",
    set: "start",
    unit: ["routine", "routines"],
  },
  { id: "safe-harbour", title: "Safe Harbour", set: "start" },
  {
    id: "try-them-all",
    title: "Try Them All",
    set: "start",
    steps: 3,
    unit: ["mode", "modes"],
  },

  // B.3 Sessions completed
  { id: "anchored", title: "Anchored", set: "sessions", tiers: [5, 25, 100, 500], unit: sessions },
  {
    id: "deep-water",
    title: "Deep Water",
    set: "sessions",
    tiers: [5, 25, 100, 500],
    unit: ["hour", "hours"],
  },
  {
    id: "buddy-noticed",
    title: "Buddy Noticed",
    set: "sessions",
    tiers: [10, 50, 200, 500],
    unit: sessions,
  },
  {
    id: "double-shift",
    title: "Double Shift",
    set: "sessions",
    tiers: [2, 3, 4, 5],
    unit: ["session in a day", "sessions in a day"],
  },

  // B.4 Streaks and check-ins
  {
    id: "on-a-roll",
    title: "On a Roll",
    set: "streaks",
    tiers: [3, 7, 30, 100],
    unit: ["day in a row", "days in a row"],
  },
  {
    id: "show-up",
    title: "Show Up",
    set: "streaks",
    tiers: [10, 50, 150, 365],
    unit: ["day", "days"],
  },
  {
    id: "weekend-warrior",
    title: "Weekend Warrior",
    set: "streaks",
    tiers: [1, 4, 12, 26],
    unit: ["weekend", "weekends"],
  },

  // B.5 Routines
  {
    id: "right-on-time",
    title: "Right on Time",
    set: "routines",
    tiers: [5, 25, 100, 250],
    unit: sessions,
  },
  {
    id: "never-miss",
    title: "Never Miss",
    set: "routines",
    tiers: [5, 10, 25, 50],
    unit: ["in a row", "in a row"],
  },
  {
    id: "routine-builder",
    title: "Routine Builder",
    set: "routines",
    tiers: [2, 3, 5, 8],
    unit: ["routine", "routines"],
  },

  // B.6 Modes and focus
  { id: "locked-in", title: "Locked In", set: "focus", tiers: [5, 25, 100, 250], unit: sessions },
  { id: "unbroken", title: "Unbroken", set: "focus", tiers: [1, 10, 50, 100], unit: sessions },
  {
    id: "back-on-track",
    title: "Back on Track",
    set: "focus",
    tiers: [5, 25, 100, 250],
    unit: sessions,
  },
  {
    id: "second-wind",
    title: "Second Wind",
    set: "focus",
    tiers: [1, 10, 50, 100],
    unit: sessions,
  },
  { id: "hands-on", title: "Hands On", set: "focus", tiers: [5, 25, 100, 250], unit: sessions },

  // B.7 Time of day and long sessions (one-off)
  { id: "early-bird", title: "Early Bird", set: "time", unit: sessions },
  { id: "night-owl", title: "Night Owl", set: "time", unit: sessions },
  { id: "long-haul", title: "The Long Haul", set: "time", unit: sessions },
  { id: "marathon", title: "Marathon", set: "time", unit: sessions },

  // B.8 Collector
  {
    id: "badge-collector",
    title: "Badge Collector",
    set: "collector",
    tiers: [5, 15, 25, 27],
    unit: ["award", "awards"],
  },
];

export const AWARD_IDS: readonly string[] = AWARDS.map((award) => award.id);

export function awardById(id: string): AwardDefinition | undefined {
  return AWARDS.find((award) => award.id === id);
}

/** The tier `progress` reaches, or null below bronze. */
export function tierForProgress(award: AwardDefinition, progress: number): Tier | null {
  const tiers = award.tiers;
  if (!tiers) return null;
  let tier: Tier | null = null;
  for (let index = 0; index < tiers.length; index += 1) {
    if (progress >= (tiers[index] ?? Number.POSITIVE_INFINITY)) {
      tier = (["bronze", "silver", "gold", "diamond"] as const)[index] ?? null;
    }
  }
  return tier;
}

/** The next target after the current progress, for the progress bar. */
export function nextTarget(award: AwardDefinition, progress: number): number | null {
  if (award.steps !== undefined) return progress < award.steps ? award.steps : null;
  if (!award.tiers) return progress >= 1 ? null : 1;
  return award.tiers.find((threshold) => progress < threshold) ?? null;
}
