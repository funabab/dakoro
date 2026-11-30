import type { ActivityKind } from "~/lib/progress";
import type { RoutineOccurrence } from "~/lib/routines/occurrences";
import type { BuddyAvatarChoice } from "../../shared/buddy/avatar";
import type { NotificationChoice } from "../../shared/notifications";
import type { EarnedAward } from "../awards/AwardBadge";

export type SessionPlace = "device" | "offline";
export type SessionMode = "relaxed" | "focused" | "locked-in";

/**
 * What session setup hands to the session view (PRD 9.4). `mode` and
 * `keyNames` only apply on this device; offline sessions carry neither.
 */
export interface SessionSetup {
  goal: string;
  where: SessionPlace;
  minutes: number;
  mode?: SessionMode;
  keyNames: readonly string[];
}

/** A session the user completed, offered again under the composer. */
export interface RecentSession {
  id: string;
  goal: string;
  where: SessionPlace;
  minutes: number;
  mode?: SessionMode;
}

/** One upcoming routine occurrence (PRD 9.11). */
export interface Occurrence {
  id: string;
  name: string;
  /** The day it falls on, as an ISO date. */
  day: string;
  /** Start and end as local 24-hour times, e.g. "21:30". */
  start: string;
  end: string;
  /** Mode and place, e.g. "Focused · On screen". */
  setup: string;
  /** In its join window: highlighted, with Join. Otherwise Skip. */
  due?: boolean;
  /** Minutes left in the join window, when due. */
  closesIn?: number;
  /** The engine's occurrence, which Join and Skip act on. */
  source?: RoutineOccurrence;
}

/** One activity log entry (PRD 9.12). */
export interface ActivityEntry {
  id: string;
  kind: ActivityKind;
  tone: "done" | "award" | "neutral" | "missed";
  /** The award an award entry is about, for its badge icon. */
  awardId?: string;
  title: string;
  detail?: string;
  when: string;
}

export interface DashboardData {
  /** The name Buddy uses ("Friend" by default). */
  name: string;
  /** Buddy's avatar: Eri unless the user picked a character (PRD 9.1 step 5). */
  buddyAvatar: BuddyAvatarChoice;
  streak: number;
  /** Whether a session was completed today. */
  doneToday: boolean;
  /** Completed sessions per day, oldest first, ending today. */
  checkIns: readonly number[];
  /** Today, as an ISO date in the user's recorded time zone. */
  today: string;
  upcoming: readonly Occurrence[];
  activity: readonly ActivityEntry[];
  /** Recently completed sessions, newest first, to do again. */
  recent: readonly RecentSession[];
  /** The browser's notification permission, for the dashboard's notice. */
  notifications: NotificationChoice;
  /** Awards earned outside a session, celebrated on arrival (PRD 9.3). */
  awards: readonly EarnedAward[];
}
