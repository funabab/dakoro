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
import { type AwardDefinition, awardById } from "~/lib/progress/catalog";
import { TIERS, type Tier } from "~/lib/progress/types";
import type { AwardTier, EarnedAward } from "./AwardBadge";

/**
 * The award UI's side of the catalog: the stand-in badge icon for each
 * award (PRD B.10) and the few words that say what earned a one-off.
 * Ids, titles and thresholds come from the progress catalog, so the logic
 * owns them; this file only maps them to what the badge and the cards show.
 * The icons are the approved ones from `design/onboarding-slice`.
 */
const ICONS: Record<string, IconSvgElement> = {
  "first-anchor": AnchorIcon,
  "meet-buddy": WavingHand01Icon,
  "game-plan": CheckListIcon,
  "screen-time": ComputerCheckIcon,
  "off-the-grid": CookingPotIcon,
  "creature-of-habit": RepeatIcon,
  "safe-harbour": LighthouseIcon,
  "try-them-all": SlidersHorizontalIcon,
  anchored: AnchorIcon,
  "deep-water": GaugeIcon,
  "buddy-noticed": ViewIcon,
  "double-shift": Clock05Icon,
  "on-a-roll": FireIcon,
  "show-up": CalendarCheckIn01Icon,
  "weekend-warrior": Sun03Icon,
  "right-on-time": AlarmClockIcon,
  "never-miss": Link04Icon,
  "routine-builder": Layers01Icon,
  "locked-in": SquareLock02Icon,
  unbroken: MinusSignCircleIcon,
  "back-on-track": ArrowTurnForwardIcon,
  "second-wind": FastWindIcon,
  "hands-on": Wrench01Icon,
  "early-bird": BirdIcon,
  "night-owl": Moon02Icon,
  "long-haul": HourglassIcon,
  marathon: LaurelWreath01Icon,
  "badge-collector": Award02Icon,
};

/** What earned a one-off award, in the few words the cards have room for. */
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
 * progress API reports the id and the tier reached; the title, the icon,
 * the rim and the fact come from the catalogs.
 */
export function earnedAward(awardId: string, tier: Tier | null, title?: string): EarnedAward {
  const def = awardById(awardId);
  const badgeTier: AwardTier = tier ?? "one-off";
  return {
    id: awardId,
    title: def?.title ?? title ?? "Achievement",
    tier: badgeTier,
    icon: ICONS[awardId] ?? AnchorIcon,
    detail: detailFor(def, tier),
  };
}
