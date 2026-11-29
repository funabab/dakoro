import {
  AlarmClockIcon,
  AnchorIcon,
  ArrowTurnForwardIcon,
  Award02Icon,
  BirdIcon,
  CalendarCheckIn01Icon,
  CheckListIcon,
  Clock05Icon,
  ComputerCheckIcon,
  CookingPotIcon,
  FastWindIcon,
  FireIcon,
  GaugeIcon,
  HourglassIcon,
  LaurelWreath01Icon,
  Layers01Icon,
  LighthouseIcon,
  Link04Icon,
  MinusSignCircleIcon,
  Moon02Icon,
  RepeatIcon,
  SlidersHorizontalIcon,
  SquareLock02Icon,
  Sun03Icon,
  ViewIcon,
  WavingHand01Icon,
  Wrench01Icon,
} from "@hugeicons/core-free-icons";
import type { IconSvgElement } from "@hugeicons/react";

/** The sets, in page order: "Getting started" always comes first (PRD 9.14). */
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

/** The tiers, in the order they are reached (PRD B.1). */
export const TIERS = ["bronze", "silver", "gold", "diamond"] as const;
export type Tier = (typeof TIERS)[number];
export const TIER_LABEL: Record<Tier, string> = {
  bronze: "Bronze",
  silver: "Silver",
  gold: "Gold",
  diamond: "Diamond",
};

export interface AwardDef {
  id: string;
  title: string;
  /** How to earn it, as one sentence. */
  how: string;
  set: AwardSet;
  /** The stand-in for the badge's centre icon (PRD B.10). */
  icon: IconSvgElement;
  /** What the badge's centre shows, for the art brief. */
  art: string;
  /** Tiered awards: what each tier needs, bronze to diamond. One-off awards have none. */
  tiers?: readonly [number, number, number, number];
  /** What is counted: "session", "sessions". Also set on a one-off award that has steps. */
  unit?: readonly [one: string, many: string];
  /** A one-off award earned in countable steps (Try Them All: 3 modes). */
  steps?: number;
}

const sessions = ["session", "sessions"] as const;

/** Every award in PRD Appendix B, in the order of its tables. */
export const AWARDS: readonly AwardDef[] = [
  // B.2 Getting started (one-off)
  {
    id: "first-anchor",
    title: "First Anchor",
    how: "Complete your first session.",
    set: "start",
    icon: AnchorIcon,
    art: "an anchor dropping into water",
  },
  {
    id: "meet-buddy",
    title: "Meet Buddy",
    how: "Set your own name or Buddy's avatar. If you never do, it's yours at the end of your first session.",
    set: "start",
    icon: WavingHand01Icon,
    art: "a waving hand next to a small smiling face",
  },
  {
    id: "game-plan",
    title: "Game Plan",
    how: "Tell Buddy your plan at the start of a session.",
    set: "start",
    icon: CheckListIcon,
    art: "a short checklist",
  },
  {
    id: "screen-time",
    title: "Screen Time, Well Spent",
    how: "Complete your first on-screen session.",
    set: "start",
    icon: ComputerCheckIcon,
    art: "a monitor with a tick on it",
  },
  {
    id: "off-the-grid",
    title: "Off the Grid",
    how: "Complete your first offline session.",
    set: "start",
    icon: CookingPotIcon,
    art: "a pot on a stove, or a pencil on paper",
  },
  {
    id: "creature-of-habit",
    title: "Creature of Habit",
    how: "Create your first routine.",
    set: "start",
    icon: RepeatIcon,
    art: "a calendar page with a looping arrow",
  },
  {
    id: "safe-harbour",
    title: "Safe Harbour",
    how: "Sign in with Google to keep your progress.",
    set: "start",
    icon: LighthouseIcon,
    art: "a small harbour with a lighthouse",
  },
  {
    id: "try-them-all",
    title: "Try Them All",
    how: "Complete a session in each mode: Relaxed, Focused and Locked in.",
    set: "start",
    icon: SlidersHorizontalIcon,
    art: "three stacked dials",
    steps: 3,
    unit: ["mode", "modes"],
  },
  // B.3 Sessions completed
  {
    id: "anchored",
    title: "Anchored",
    how: "Complete sessions.",
    set: "sessions",
    icon: AnchorIcon,
    art: "an anchor",
    tiers: [5, 25, 100, 500],
    unit: sessions,
  },
  {
    id: "deep-water",
    title: "Deep Water",
    how: "Add up focused time across completed sessions.",
    set: "sessions",
    icon: GaugeIcon,
    art: "a depth gauge",
    tiers: [5, 25, 100, 500],
    unit: ["hour", "hours"],
  },
  {
    id: "buddy-noticed",
    title: "Buddy Noticed",
    how: "Finish sessions where Buddy saw you were done, without asking.",
    set: "sessions",
    icon: ViewIcon,
    art: "an eye with a tick inside",
    tiers: [10, 50, 200, 500],
    unit: sessions,
  },
  {
    id: "double-shift",
    title: "Double Shift",
    how: "Complete several sessions in one day.",
    set: "sessions",
    icon: Clock05Icon,
    art: "two overlapping clocks",
    tiers: [2, 3, 4, 5],
    unit: ["session in a day", "sessions in a day"],
  },
  // B.4 Streaks and check-ins
  {
    id: "on-a-roll",
    title: "On a Roll",
    how: "Keep a daily streak: days in a row with a completed session.",
    set: "streaks",
    icon: FireIcon,
    art: "a flame",
    tiers: [3, 7, 30, 100],
    unit: ["day in a row", "days in a row"],
  },
  {
    id: "show-up",
    title: "Show Up",
    how: "Add up check-in days. They don't need to be in a row.",
    set: "streaks",
    icon: CalendarCheckIn01Icon,
    art: "a calendar grid with filled squares",
    tiers: [10, 50, 150, 365],
    unit: ["day", "days"],
  },
  {
    id: "weekend-warrior",
    title: "Weekend Warrior",
    how: "Complete a session on both Saturday and Sunday.",
    set: "streaks",
    icon: Sun03Icon,
    art: "a sun over a calendar's last two columns",
    tiers: [1, 4, 12, 26],
    unit: ["weekend", "weekends"],
  },
  // B.5 Routines
  {
    id: "right-on-time",
    title: "Right on Time",
    how: "Join routine sessions on time and complete them.",
    set: "routines",
    icon: AlarmClockIcon,
    art: "an alarm clock",
    tiers: [5, 25, 100, 250],
    unit: sessions,
  },
  {
    id: "never-miss",
    title: "Never Miss",
    how: "Complete one routine's sessions in a row with no miss. Skips don't break the run.",
    set: "routines",
    icon: Link04Icon,
    art: "a chain of linked rings",
    tiers: [5, 10, 25, 50],
    unit: ["in a row", "in a row"],
  },
  {
    id: "routine-builder",
    title: "Routine Builder",
    how: "Keep several routines active at the same time.",
    set: "routines",
    icon: Layers01Icon,
    art: "stacked calendar pages",
    tiers: [2, 3, 5, 8],
    unit: ["routine", "routines"],
  },
  // B.6 Modes and focus
  {
    id: "locked-in",
    title: "Locked In",
    how: "Complete sessions in Locked in mode.",
    set: "focus",
    icon: SquareLock02Icon,
    art: "a padlock",
    tiers: [5, 25, 100, 250],
    unit: sessions,
  },
  {
    id: "unbroken",
    title: "Unbroken",
    how: "Complete a Focused or Locked in session of 25 minutes or more without a nudge.",
    set: "focus",
    icon: MinusSignCircleIcon,
    art: "a straight unbroken line through a circle",
    tiers: [1, 10, 50, 100],
    unit: sessions,
  },
  {
    id: "back-on-track",
    title: "Back on Track",
    how: "Complete a session after Buddy nudged you during it.",
    set: "focus",
    icon: ArrowTurnForwardIcon,
    art: "a curved arrow rejoining a straight path",
    tiers: [5, 25, 100, 250],
    unit: sessions,
  },
  {
    id: "second-wind",
    title: "Second Wind",
    how: "Complete a session after extending it.",
    set: "focus",
    icon: FastWindIcon,
    art: "a gust of wind",
    tiers: [1, 10, 50, 100],
    unit: sessions,
  },
  {
    id: "hands-on",
    title: "Hands On",
    how: "Complete offline sessions.",
    set: "focus",
    icon: Wrench01Icon,
    art: "two hands holding a tool",
    tiers: [5, 25, 100, 250],
    unit: sessions,
  },
  // B.7 Time of day and long sessions (one-off)
  {
    id: "early-bird",
    title: "Early Bird",
    how: "Complete a session that starts before 7 am.",
    set: "time",
    icon: BirdIcon,
    art: "a bird at sunrise",
  },
  {
    id: "night-owl",
    title: "Night Owl",
    how: "Complete a session that starts after 10 pm.",
    set: "time",
    icon: Moon02Icon,
    art: "an owl under a moon",
  },
  {
    id: "long-haul",
    title: "The Long Haul",
    how: "Complete a single session of 60 minutes or more.",
    set: "time",
    icon: HourglassIcon,
    art: "an hourglass",
  },
  {
    id: "marathon",
    title: "Marathon",
    how: "Complete a single session of 2 hours or more.",
    set: "time",
    icon: LaurelWreath01Icon,
    art: "an hourglass with a laurel ring",
  },
  // B.8 Collector
  {
    id: "badge-collector",
    title: "Badge Collector",
    how: "Earn other awards, at any level.",
    set: "collector",
    icon: Award02Icon,
    art: "a pinboard of small badges",
    tiers: [5, 15, 25, 27],
    unit: ["award", "awards"],
  },
];

export function awardById(id: string) {
  return AWARDS.find((award) => award.id === id);
}
