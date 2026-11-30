import type { EarnedAward } from "~/features/awards/AwardBadge";
import type { AwardEngine } from "~/features/awards/engine";

export interface FakeAwardEngine extends AwardEngine {
  readonly sessionCalls: string[];
  readonly logCalls: string[];
  readonly unseenCalls: string[];
  readonly seenCalls: string[][];
}

/** A deterministic engine for tests. */
export function createFakeAwardEngine(
  options: { session?: readonly EarnedAward[]; unseen?: readonly EarnedAward[] } = {},
): FakeAwardEngine {
  const sessionCalls: string[] = [];
  const logCalls: string[] = [];
  const unseenCalls: string[] = [];
  const seenCalls: string[][] = [];
  return {
    sessionCalls,
    logCalls,
    unseenCalls,
    seenCalls,
    async session(sessionId) {
      sessionCalls.push(sessionId);
      return options.session ?? [];
    },
    async log(sessionId) {
      logCalls.push(sessionId);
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

/** Three sample badges for tests. */
export const SAMPLE_AWARDS: readonly EarnedAward[] = [
  {
    id: "first-anchor",
    title: "First Anchor",
    tier: "one-off",
    detail: "Your first session",
  },
  {
    id: "game-plan",
    title: "Game Plan",
    tier: "one-off",
    detail: "You planned first",
  },
  {
    id: "screen-time",
    title: "Screen Time, Well Spent",
    tier: "one-off",
    detail: "25 focused minutes",
  },
];
