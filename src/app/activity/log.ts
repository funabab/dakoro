import {
  Alert02Icon,
  Award01Icon,
  Calendar03Icon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Forward01Icon,
  HourglassIcon,
  PauseCircleIcon,
} from "@hugeicons/core-free-icons";
import type { IconSvgElement } from "@hugeicons/react";
import type { AwardTier } from "../awards/AwardBadge";
import type { SessionMode, SessionPlace } from "../dashboard/types";

export type Outcome = "completed" | "not-completed" | "interrupted" | "technical";

/**
 * What is stored for a session (PRD 9.7) and shown in its detail. The
 * activity log of frame readings, the plan and the answer to "What got in
 * the way?" are never stored, so they are not here.
 */
export interface SessionRecord {
  goal: string;
  where: SessionPlace;
  /** On this device only. */
  mode?: SessionMode;
  /** The duration chosen at the start. */
  minutes: number;
  /** Start and end as local 24-hour times in the user's recorded time zone. */
  start: string;
  end: string;
  /** Each extension's length in minutes, in order. */
  extensions: readonly number[];
  outcome: Outcome;
  /** Completed: detected by Buddy, or confirmed by the user ("I actually finished"). */
  by?: "buddy" | "you";
  /** On-screen sessions: the judge's verdict and its 1 to 3 sentence summary. */
  verdict?: "done" | "not-done" | "unclear";
  summary?: string;
  /** A technical issue: what went wrong. */
  issue?: string;
  /** The routine it was joined from, if any. */
  routine?: string;
}

interface Stamp {
  id: string;
  /** The day it happened, as an ISO date in the user's recorded time zone. */
  day: string;
  /** Local 24-hour time, "16:42". */
  time: string;
}

/** One entry of the activity log (PRD 9.12). */
export type LogEntry = Stamp &
  (
    | { kind: "session"; session: SessionRecord }
    | { kind: "extended"; by: number; session: SessionRecord }
    | { kind: "missed" | "skipped"; routine: string }
    | { kind: "routine"; change: "created" | "changed" | "deleted"; routine: string }
    | {
        kind: "award";
        /** The award's id in the catalogue. */
        award: string;
        title: string;
        tier: AwardTier;
        /** A tier above bronze: "went up to", not "earned". */
        upgraded: boolean;
        /** What earned it: "25 sessions completed". */
        fact: string;
      }
  );

export const FILTERS = [
  { id: "all", label: "All" },
  { id: "sessions", label: "Sessions" },
  { id: "routines", label: "Routines" },
  { id: "awards", label: "Awards" },
] as const;

export type Filter = (typeof FILTERS)[number]["id"];

export function matches(entry: LogEntry, filter: Filter) {
  if (filter === "all") return true;
  if (filter === "awards") return entry.kind === "award";
  if (filter === "sessions") return entry.kind === "session" || entry.kind === "extended";
  return entry.kind === "missed" || entry.kind === "skipped" || entry.kind === "routine";
}

/** The whole session in minutes: the chosen time plus every extension. */
export function totalMinutes(session: SessionRecord) {
  return session.extensions.reduce((sum, minutes) => sum + minutes, session.minutes);
}

export const OUTCOME_LABEL: Record<Outcome, string> = {
  completed: "Completed",
  "not-completed": "Not completed",
  interrupted: "Interrupted",
  technical: "Technical issue",
};

/** Said of a completed session: who called it (PRD 9.12). */
export const BY_LABEL = { buddy: "Buddy saw you finish", you: "You confirmed it" } as const;

/** Said of the two neutral outcomes (PRD 9.13). */
export const NEUTRAL = "Doesn't count for or against you";

export interface RowText {
  icon: IconSvgElement;
  tone: "done" | "award" | "neutral" | "missed";
  title: string;
  detail?: string;
}

const TIER_WORD: Record<AwardTier, string> = {
  "one-off": "",
  bronze: "bronze",
  silver: "silver",
  gold: "gold",
  diamond: "diamond",
};

/** One entry as a row: the same words the dashboard's recent activity uses. */
export function rowText(entry: LogEntry): RowText {
  switch (entry.kind) {
    case "session": {
      const { session } = entry;
      const length = `${totalMinutes(session)} min`;
      const goal = `“${session.goal}”`;
      if (session.outcome === "completed") {
        return {
          icon: CheckmarkCircle02Icon,
          tone: "done",
          title: `Completed ${goal}`,
          detail: `${length} · ${BY_LABEL[session.by ?? "you"]}`,
        };
      }
      if (session.outcome === "not-completed") {
        return {
          icon: CancelCircleIcon,
          tone: "neutral",
          title: `Didn't finish ${goal}`,
          detail: `${length} · Not completed`,
        };
      }
      if (session.outcome === "interrupted") {
        return {
          icon: PauseCircleIcon,
          tone: "neutral",
          title: `Interrupted ${goal}`,
          detail: NEUTRAL,
        };
      }
      return {
        icon: Alert02Icon,
        tone: "neutral",
        title: `Technical issue in ${goal}`,
        detail: session.issue,
      };
    }
    case "extended":
      return {
        icon: HourglassIcon,
        tone: "neutral",
        title: `Extended “${entry.session.goal}”`,
        detail: `by ${entry.by} min`,
      };
    case "missed":
      return { icon: Clock01Icon, tone: "missed", title: `You missed ${entry.routine}` };
    case "skipped":
      return { icon: Forward01Icon, tone: "neutral", title: `Skipped ${entry.routine}` };
    case "routine":
      return {
        icon: Calendar03Icon,
        tone: "neutral",
        title: `${{ created: "Created", changed: "Changed", deleted: "Deleted" }[entry.change]} the routine ${entry.routine}`,
      };
    case "award":
      return {
        icon: Award01Icon,
        tone: "award",
        title: entry.upgraded
          ? `${entry.title} went up to ${TIER_WORD[entry.tier]}`
          : `Earned ${entry.title}`,
        detail: entry.fact,
      };
  }
}

export interface DayGroup {
  day: string;
  entries: LogEntry[];
}

/** Newest-first entries cut into days, in the order given. */
export function groupByDay(entries: readonly LogEntry[]): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const entry of entries) {
    const last = groups[groups.length - 1];
    if (last && last.day === entry.day) last.entries.push(entry);
    else groups.push({ day: entry.day, entries: [entry] });
  }
  return groups;
}

const DAY_MS = 86_400_000;
const LONG = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});
const LONG_YEAR = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** "Today", "Yesterday", then "Friday 27 November" (with the year once it differs). */
export function dayLabel(day: string, today: string) {
  const at = new Date(`${day}T00:00:00Z`);
  const now = new Date(`${today}T00:00:00Z`);
  const ago = Math.round((now.getTime() - at.getTime()) / DAY_MS);
  if (ago === 0) return "Today";
  if (ago === 1) return "Yesterday";
  const format = at.getUTCFullYear() === now.getUTCFullYear() ? LONG : LONG_YEAR;
  return format.format(at).replace(",", "");
}

/** Completed sessions on a day, from the check-in counts that end today. */
export function checkInsOn(day: string, today: string, checkIns: readonly number[]) {
  const ago = Math.round(
    (new Date(`${today}T00:00:00Z`).getTime() - new Date(`${day}T00:00:00Z`).getTime()) / DAY_MS,
  );
  return checkIns[checkIns.length - 1 - ago] ?? 0;
}
