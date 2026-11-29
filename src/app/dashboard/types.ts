import type { IconSvgElement } from "@hugeicons/react";
import type { BuddyAvatarProfile } from "../auth/buddy-profile";

/** One upcoming routine occurrence (PRD 9.11). */
export interface Occurrence {
  id: string;
  name: string;
  /** Short start label, e.g. "Now", "14:00", "Tomorrow 07:00". */
  when: string;
  /** Duration, mode and place, e.g. "25 min · Focused · On screen". */
  setup: string;
  /** In its join window: highlighted, with Join. Otherwise Skip. */
  due?: boolean;
  /** Minutes left in the join window, when due. */
  closesIn?: number;
}

/** One activity log entry (PRD 9.12). */
export interface ActivityEntry {
  id: string;
  icon: IconSvgElement;
  tone: "done" | "award" | "neutral" | "missed";
  title: string;
  detail?: string;
  when: string;
}

export interface DashboardData {
  /** The name Buddy uses ("Friend" by default). */
  name: string;
  /** Eri by default, or the DiceBear character the user picked. */
  avatar: BuddyAvatarProfile;
  streak: number;
  /** Whether a session was completed today. */
  doneToday: boolean;
  /** Completed sessions per day, oldest first, ending today. */
  checkIns: readonly number[];
  /** Today, as an ISO date in the user's recorded time zone. */
  today: string;
  upcoming: readonly Occurrence[];
  activity: readonly ActivityEntry[];
}
