import type { InfoTipContent } from "../../shared/InfoTip";

/** The Achievements screen's approved info tips (owner, 2026-11-29). */
export const ACHIEVEMENT_TIPS = {
  achievements: {
    text: "Awards for milestones. Only completed sessions of 10 minutes or more count, and an award is never taken away.",
  },
  tiers: {
    text: "Bronze, Silver, Gold, then Diamond. Each new tier upgrades the badge, and you keep it for good.",
  },
} as const satisfies Record<string, InfoTipContent>;
