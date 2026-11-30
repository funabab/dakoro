import {
  ComputerIcon,
  Leaf01Icon,
  SquareLock02Icon,
  Target02Icon,
  Tree02Icon,
} from "@hugeicons/core-free-icons";
import type { IconSvgElement } from "@hugeicons/react";
import { useState } from "react";
import type { InfoTipContent } from "../../shared/InfoTip";
import type { SessionMode, SessionPlace, SessionSetup } from "../dashboard/types";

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

/**
 * What both setup forms start from when no account settings are given (PRD
 * 9.6: Relaxed, 25 minutes, this device). The app passes the account's
 * session defaults instead (PRD 9.15).
 */
export const DEFAULT_SETUP: Omit<SetupDraft, "goal"> = {
  where: "device",
  minutes: 25,
  mode: "relaxed",
};

/**
 * Goal examples for the field's placeholder (owner, round 4). One is
 * picked at random each time a goal field appears, whether or not the
 * user has sessions. This list is the only place they live.
 */
export const GOAL_EXAMPLES = [
  "Clear my inbox",
  "Read one chapter",
  "Tidy my desk",
  "Finish lesson 4",
  "Draft the cover letter",
  "Practise guitar",
  "Plan tomorrow",
  "Fix that one bug",
] as const;

/** One goal example, chosen when the component mounts and kept until it unmounts. */
export function useGoalExample(fixed?: string): string {
  const [example] = useState(
    () => GOAL_EXAMPLES[Math.floor(Math.random() * GOAL_EXAMPLES.length)] ?? GOAL_EXAMPLES[0],
  );
  return fixed ?? example;
}

/** What setup hands to the session view: offline sessions carry no mode or key names. */
export function toSessionSetup(draft: SetupDraft, names: readonly string[]): SessionSetup {
  const onDevice = draft.where === "device";
  return {
    goal: draft.goal.trim(),
    where: draft.where,
    minutes: draft.minutes,
    mode: onDevice ? draft.mode : undefined,
    keyNames: onDevice ? names : [],
  };
}

export const PLACES: Record<SessionPlace, { label: string; hint: string; icon: IconSvgElement }> = {
  device: { label: "This device", hint: "Buddy watches your screen", icon: ComputerIcon },
  offline: { label: "Offline", hint: "Away from the computer", icon: Tree02Icon },
};

/**
 * The owner's info tips (2026-11-29), one per setting that isn't
 * self-explanatory. Where, mode and the session facts are structured as the
 * owner asked: a lead line, then one bold label per line.
 */
export const SETUP_TIPS: Record<"where" | "minutes" | "mode" | "watching", InfoTipContent> = {
  where: {
    lead: "Where you'll do the task.",
    items: [
      {
        label: "This device",
        text: "Buddy watches your screen while you work, on this computer only.",
      },
      {
        label: "Offline",
        text: "you're working away from the screen; Buddy keeps time and checks in at the end.",
      },
    ],
  },
  minutes: {
    text: "A check-in point, not a deadline. When time's up, Buddy asks how it went and offers more time.",
  },
  mode: {
    lead: "How Buddy reacts when you drift.",
    items: [
      { label: "Relaxed", text: "never nudges." },
      { label: "Focused", text: "nudges after 2 minutes off task." },
      { label: "Locked in", text: "nudges sooner." },
    ],
  },
  watching: {
    text: "Words Buddy looks for on your screen to tell if you're on task, made from your goal. Edit or remove them; clear them all and Buddy makes new ones.",
  },
};

/**
 * The composer's one tip (owner, 2026-11-29): the three chips shape the
 * session together, so the (i) after them explains all three at once
 * instead of hiding a separate tip inside each chip's menu.
 */
export const COMPOSER_TIP: InfoTipContent = {
  lead: "How this session runs.",
  items: [
    { label: "Where", text: "this device, where Buddy watches your screen, or offline." },
    { label: "How long", text: "a check-in point, not a deadline." },
    { label: "Mode", text: "how soon Buddy nudges you when you drift." },
  ],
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
