import {
  ComputerIcon,
  Leaf01Icon,
  SquareLock02Icon,
  Target02Icon,
  Tree02Icon,
} from "@hugeicons/core-free-icons";
import type { IconSvgElement } from "@hugeicons/react";
import type { SessionMode, SessionPlace } from "../dashboard/types";

/** The slider's steps, in minutes (PRD 9.4). Longer sessions need the manual input. */
export const DURATION_STEPS = [5, 10, 15, 25, 30, 45, 60] as const;
export const MIN_MINUTES = 5;

/** What the user is choosing in setup, before it becomes a `SessionSetup`. */
export interface SetupDraft {
  goal: string;
  where: SessionPlace;
  minutes: number;
  mode: SessionMode;
}

export const PLACES: Record<SessionPlace, { label: string; hint: string; icon: IconSvgElement }> = {
  device: { label: "This device", hint: "Buddy watches your screen", icon: ComputerIcon },
  offline: { label: "Offline", hint: "Away from the computer", icon: Tree02Icon },
};

export const MODES: Record<SessionMode, { label: string; hint: string; icon: IconSvgElement }> = {
  relaxed: { label: "Relaxed", hint: "Watches quietly, no nudges", icon: Leaf01Icon },
  focused: { label: "Focused", hint: "Nudges after 2 minutes off task", icon: Target02Icon },
  "locked-in": { label: "Locked in", hint: "Nudges within a minute", icon: SquareLock02Icon },
};

/** The slider's steps under the developers' maximum (PRD 9.4). */
export function sliderSteps(maxMinutes: number) {
  const steps = DURATION_STEPS.filter((step) => step < maxMinutes);
  return maxMinutes <= 60 ? [...steps, maxMinutes] : steps;
}

const SPLIT = /\s*(?:,|;|\.|\bthen\b|\band\b|\bfor\b|\bin\b|\bon\b|\bwith\b|\bfrom\b)\s*/i;
const SKIP = new Set(
  "a an the my our your to of it its this that once out loud up all some one do get make finish start draft write read clear tidy practise practice proofread study work review".split(
    " ",
  ),
);

/**
 * Stand-in for the on-device model that prepares key names from the goal
 * (PRD 9.4): a few short noun phrases. The real ones come from Gemini Nano.
 */
export function prepareKeyNames(goal: string): string[] {
  const names = goal
    .split(SPLIT)
    .map((part) =>
      part
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s-]/gu, "")
        .split(/\s+/)
        .filter((word) => word && !SKIP.has(word))
        .slice(0, 3)
        .join(" "),
    )
    .filter((name) => name.length > 2);
  return [...new Set(names)].slice(0, 3);
}
