import { AnchorIcon, CheckListIcon, ComputerCheckIcon } from "@hugeicons/core-free-icons";
import type { EarnedAward } from "./AwardBadge";

/**
 * The one seam between the app and the progress engine (PR #16). The
 * session end asks which awards a finished session earned; the dashboard
 * asks which awards have not been celebrated yet. Both are intentionally
 * small so #16's `evaluateAwards("session")`, `readUnseenAward` and
 * `markAwardsSeen` can replace the bodies without touching the screens.
 */
export interface AwardEngine {
  /** Awards this session earned, after its record is saved. */
  session(sessionId: string): Promise<readonly EarnedAward[]>;
  /** Awards earned outside a session that the dashboard has not shown yet. */
  unseen(uid: string): Promise<readonly EarnedAward[]>;
  /** Called when the user dismisses a card or finishes the carousel. */
  markSeen(awardIds: readonly string[]): Promise<void>;
}

/**
 * Until the progress engine is in development, nothing is earned and
 * nothing is left to celebrate; the screens behave as they will on a new
 * account.
 *
 * TODO(#16): replace each body with the progress API once PR #16 merges:
 * `defaultProgressApi().evaluateAwards({ kind: "session", sessionId })`,
 * `readAwards()` filtered by `unseen`, and `markAwardsSeen(ids)`, mapping
 * the celebration ids through the catalog for the icon and the fact.
 */
export function createDefaultAwardEngine(): AwardEngine {
  return {
    async session() {
      return [];
    },
    async unseen() {
      return [];
    },
    async markSeen() {
      // Nothing is stored before #16.
    },
  };
}

export interface FakeAwardEngine extends AwardEngine {
  readonly sessionCalls: string[];
  readonly unseenCalls: string[];
  readonly seenCalls: string[][];
}

/** A deterministic engine for tests and the development scenarios. */
export function createFakeAwardEngine(
  options: { session?: readonly EarnedAward[]; unseen?: readonly EarnedAward[] } = {},
): FakeAwardEngine {
  const sessionCalls: string[] = [];
  const unseenCalls: string[] = [];
  const seenCalls: string[][] = [];
  return {
    sessionCalls,
    unseenCalls,
    seenCalls,
    async session(sessionId) {
      sessionCalls.push(sessionId);
      return options.session ?? [];
    },
    async unseen(uid) {
      unseenCalls.push(uid);
      return options.unseen ?? [];
    },
    async markSeen(awardIds) {
      seenCalls.push([...awardIds]);
    },
  };
}

/** The sample badges for the development scenarios and screenshots. */
export const SAMPLE_AWARDS: readonly EarnedAward[] = [
  { title: "First Anchor", tier: "one-off", icon: AnchorIcon, detail: "Your first session" },
  { title: "Game Plan", tier: "one-off", icon: CheckListIcon, detail: "You planned first" },
  {
    title: "Screen Time, Well Spent",
    tier: "one-off",
    icon: ComputerCheckIcon,
    detail: "25 focused minutes",
  },
];
