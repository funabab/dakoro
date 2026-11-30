import type { ReactNode } from "react";
import type { BuddyAvatarChoice } from "../../shared/buddy/avatar";
import type { InfoTipContent } from "../../shared/InfoTip";
import type { SessionSetup } from "../dashboard/types";

/** What session setup hands to the session view (PRD 9.4). */
export type { SessionSetup } from "../dashboard/types";

/**
 * What Buddy's badge shows. The four emoji are what Buddy is seeing
 * (PRD 9.6); `issue` is the lost-model state; `done` marks a completed
 * session; `none` is the intro, the end prompts and every offline session.
 */
export type BuddyStatus = "none" | "calm" | "curious" | "thinking" | "talking" | "issue" | "done";

/** `ready` before the timer starts, `stopped` once the end flow begins. */
export type SessionClock = {
  totalSeconds: number;
  leftSeconds: number;
  state: "ready" | "running" | "stopped";
};

/** One thing said in the session view. The plan turn is never stored. */
export type Turn = {
  id: string;
  who: "buddy" | "you";
  text: ReactNode;
  /** Something Buddy shows with its words, such as what it saw. */
  extra?: ReactNode;
};

/**
 * Buddy's avatar. Eri is the default; a user who picked a DiceBear
 * character sees that instead (owner, round 4).
 */
export type BuddyLook = BuddyAvatarChoice;

/** The title when the session has no routine to name it. */
export const SESSION_TITLE = "Session with Buddy";

export type MusicState = { on: boolean; volume: number };

/** Everything the session view needs to draw one moment of a session. */
export type SessionViewProps = {
  /**
   * A short name for the session: the routine's name when it was joined
   * from one, `SESSION_TITLE` otherwise. Never the goal, which can be any
   * length and has its own place under the title (owner, round 5).
   */
  title?: string;
  setup: SessionSetup;
  clock: SessionClock;
  status: BuddyStatus;
  /** Buddy's avatar; Eri when omitted. */
  buddy?: BuddyLook;
  /** The conversation so far, oldest first. */
  turns: readonly Turn[];
  /** Buddy is working out a reply (PRD 9.7's thinking state). */
  thinking?: boolean;
  /** A quiet line shown while Buddy has nothing to say. */
  resting?: ReactNode;
  /** The one set of controls for this moment. */
  actions?: ReactNode;
  /**
   * Replaces Buddy's face: the badges in the awards moment, Eri's "oops"
   * for a technical issue. A title takes the clock's place.
   */
  moment?: {
    art: ReactNode;
    title?: string;
    /** An info tip after the title: what it is about, and its words. */
    about?: string;
    tip?: InfoTipContent;
  };
  /** Hides the session's facts, which keep their space (the guest reminder). */
  quiet?: boolean;
  /** Buddy's models aren't ready yet (PRD 9.10): Buddy waits, greyed. */
  loading?: boolean;
  /** The app has no connection (PRD 9.18): the frame says so. */
  offline?: boolean;
  /** The music control, only while the session view offers it. */
  music?: MusicState;
  onMusicChange?: (music: MusicState) => void;
};

export function formatClock(seconds: number) {
  const whole = Math.max(0, Math.round(seconds));
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
