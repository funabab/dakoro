import type { InfoTipContent } from "../../shared/InfoTip";

/** The Activity screen's approved info tips (owner, 2026-11-29). */
export const ACTIVITY_TIPS = {
  activity: {
    text: "Everything you do in Dakoro, newest first. It can't be cleared, which keeps streaks and awards honest. Deleting your account removes it.",
  },
  verdict: {
    text: "After an on-screen session, Buddy decides from what was on your screen whether the goal was done. When it can't tell, it asks you.",
  },
} as const satisfies Record<string, InfoTipContent>;
