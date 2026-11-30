/**
 * Every achievement in PRD Appendix B, in the order of its tables.
 *
 * This is the one catalog, merged from the approved design slice's UI catalog
 * when the Achievements screen landed: the ids, titles, sets, "how" sentences
 * and tier thresholds all live here. It carries no React or icons, so the
 * awards engine can import it in Node; the badge images are looked up by id
 * from `src/features/awards/badge-art.ts`. A test pins the ids and thresholds.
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
  /** How to earn it, as one sentence, in the owner-approved words. */
  how: string;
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
  {
    id: "first-anchor",
    title: "First Anchor",
    how: "Complete your first session.",
    set: "start",
    unit: sessions,
  },
  {
    id: "meet-buddy",
    title: "Meet Buddy",
    how: "Set your own name or Buddy's avatar. If you never do, it's yours at the end of your first session.",
    set: "start",
    unit: sessions,
  },
  {
    id: "game-plan",
    title: "Game Plan",
    how: "Tell Buddy your plan at the start of a session.",
    set: "start",
    unit: sessions,
  },
  {
    id: "screen-time",
    title: "Screen Time, Well Spent",
    how: "Complete your first on-screen session.",
    set: "start",
    unit: sessions,
  },
  {
    id: "off-the-grid",
    title: "Off the Grid",
    how: "Complete your first offline session.",
    set: "start",
    unit: sessions,
  },
  {
    id: "creature-of-habit",
    title: "Creature of Habit",
    how: "Create your first routine.",
    set: "start",
    unit: ["routine", "routines"],
  },
  {
    id: "safe-harbour",
    title: "Safe Harbour",
    how: "Sign in with Google to keep your progress.",
    set: "start",
  },
  {
    id: "try-them-all",
    title: "Try Them All",
    how: "Complete a session in each mode: Relaxed, Focused and Locked in.",
    set: "start",
    steps: 3,
    unit: ["mode", "modes"],
  },

  // B.3 Sessions completed
  {
    id: "anchored",
    title: "Anchored",
    how: "Complete sessions.",
    set: "sessions",
    tiers: [5, 25, 100, 500],
    unit: sessions,
  },
  {
    id: "deep-water",
    title: "Deep Water",
    how: "Add up focused time across completed sessions.",
    set: "sessions",
    tiers: [5, 25, 100, 500],
    unit: ["hour", "hours"],
  },
  {
    id: "buddy-noticed",
    title: "Buddy Noticed",
    how: "Finish sessions where Buddy saw you were done, without asking.",
    set: "sessions",
    tiers: [10, 50, 200, 500],
    unit: sessions,
  },
  {
    id: "double-shift",
    title: "Double Shift",
    how: "Complete several sessions in one day.",
    set: "sessions",
    tiers: [2, 3, 4, 5],
    unit: ["session in a day", "sessions in a day"],
  },

  // B.4 Streaks and check-ins
  {
    id: "on-a-roll",
    title: "On a Roll",
    how: "Keep a daily streak: days in a row with a completed session.",
    set: "streaks",
    tiers: [3, 7, 30, 100],
    unit: ["day in a row", "days in a row"],
  },
  {
    id: "show-up",
    title: "Show Up",
    how: "Add up check-in days. They don't need to be in a row.",
    set: "streaks",
    tiers: [10, 50, 150, 365],
    unit: ["day", "days"],
  },
  {
    id: "weekend-warrior",
    title: "Weekend Warrior",
    how: "Complete a session on both Saturday and Sunday.",
    set: "streaks",
    tiers: [1, 4, 12, 26],
    unit: ["weekend", "weekends"],
  },

  // B.5 Routines
  {
    id: "right-on-time",
    title: "Right on Time",
    how: "Join routine sessions on time and complete them.",
    set: "routines",
    tiers: [5, 25, 100, 250],
    unit: sessions,
  },
  {
    id: "never-miss",
    title: "Never Miss",
    how: "Complete one routine's sessions in a row with no miss. Skips don't break the run.",
    set: "routines",
    tiers: [5, 10, 25, 50],
    unit: ["in a row", "in a row"],
  },
  {
    id: "routine-builder",
    title: "Routine Builder",
    how: "Keep several routines active at the same time.",
    set: "routines",
    tiers: [2, 3, 5, 8],
    unit: ["routine", "routines"],
  },

  // B.6 Modes and focus
  {
    id: "locked-in",
    title: "Locked In",
    how: "Complete sessions in Locked in mode.",
    set: "focus",
    tiers: [5, 25, 100, 250],
    unit: sessions,
  },
  {
    id: "unbroken",
    title: "Unbroken",
    how: "Complete a Focused or Locked in session of 25 minutes or more without a nudge.",
    set: "focus",
    tiers: [1, 10, 50, 100],
    unit: sessions,
  },
  {
    id: "back-on-track",
    title: "Back on Track",
    how: "Complete a session after Buddy nudged you during it.",
    set: "focus",
    tiers: [5, 25, 100, 250],
    unit: sessions,
  },
  {
    id: "second-wind",
    title: "Second Wind",
    how: "Complete a session after extending it.",
    set: "focus",
    tiers: [1, 10, 50, 100],
    unit: sessions,
  },
  {
    id: "hands-on",
    title: "Hands On",
    how: "Complete offline sessions.",
    set: "focus",
    tiers: [5, 25, 100, 250],
    unit: sessions,
  },

  // B.7 Time of day and long sessions (one-off)
  {
    id: "early-bird",
    title: "Early Bird",
    how: "Complete a session that starts before 7 am.",
    set: "time",
    unit: sessions,
  },
  {
    id: "night-owl",
    title: "Night Owl",
    how: "Complete a session that starts after 10 pm.",
    set: "time",
    unit: sessions,
  },
  {
    id: "long-haul",
    title: "The Long Haul",
    how: "Complete a single session of 60 minutes or more.",
    set: "time",
    unit: sessions,
  },
  {
    id: "marathon",
    title: "Marathon",
    how: "Complete a single session of 2 hours or more.",
    set: "time",
    unit: sessions,
  },

  // B.8 Collector
  {
    id: "badge-collector",
    title: "Badge Collector",
    how: "Earn other awards, at any level.",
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
