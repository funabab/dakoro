import type { InfoTipContent } from "../../shared/InfoTip";

/**
 * The routines screen's info tips, in the owner's words (info-tips
 * inventory, round 10). Where, How long and Mode reuse the session setup's
 * tips; the rest are the designer's and approved by the owner.
 */
export const ROUTINE_TIPS = {
  routines: {
    text: "A routine is a session on a schedule. Join opens from the start time until 10 minutes after. You can skip one before it starts.",
  },
  name: {
    text: 'A short title for lists and reminders, like "Morning reading". Leave it empty and Dakoro makes one from the goal.',
  },
  starts: {
    text: "The first day and the start time. Each session can be joined from its start time until 10 minutes after.",
  },
  repeats: {
    text: "How often it runs. Pick the closest choice, then change Every, On and Ends for anything else, like every 2 weeks on Monday and Thursday.",
  },
  ends: {
    text: "When the routine stops. On: the last day it can run. After: a number of sessions, then it stops.",
  },
  calendarFile: {
    text: "A file for Apple Calendar, Outlook and other calendar apps. It adds this routine with a reminder at the start time.",
  },
} as const satisfies Record<string, InfoTipContent>;
