import { AnchorIcon, CheckListIcon, ComputerCheckIcon } from "@hugeicons/core-free-icons";
import { defaultProgressApi, type ProgressApi } from "~/lib/progress";
import type { EarnedAward } from "./AwardBadge";
import { earnedAward } from "./catalog";

/**
 * The one seam between the app and the progress engine (PR #16). The
 * session end asks which awards a finished session earned; the dashboard
 * asks which awards have not been celebrated yet. Both are intentionally
 * small so the screens never import the progress module itself.
 */
export interface AwardEngine {
  /** Awards this session earned, after its record is saved. */
  session(sessionId: string): Promise<readonly EarnedAward[]>;
  /** Awards earned outside a session that the dashboard has not shown yet. */
  unseen(uid: string): Promise<readonly EarnedAward[]>;
  /** Called when the user dismisses a card or finishes the carousel. */
  markSeen(awardIds: readonly string[]): Promise<void>;
}

/** The progress calls the seam needs; a test can pass a fake-backed API. */
export type AwardProgressApi = Pick<
  ProgressApi,
  "evaluateAwards" | "readAwards" | "markAwardsSeen"
>;

/**
 * The real engine over the progress API. `evaluateAwards` both logs the
 * finished session once and writes the awards it earned, so a repeated
 * call celebrates nothing new; the dashboard reads the stored unseen ones.
 */
export function createDefaultAwardEngine(
  api: AwardProgressApi = defaultProgressApi(),
): AwardEngine {
  return {
    async session(sessionId) {
      const evaluation = await api.evaluateAwards({ kind: "session", sessionId });
      return evaluation.celebrated.map((award) =>
        earnedAward(award.awardId, award.tier, award.title),
      );
    },
    async unseen() {
      const awards = await api.readAwards();
      return awards
        .filter((award) => award.unseen)
        .map((award) => earnedAward(award.id, award.tier, award.title));
    },
    async markSeen(awardIds) {
      if (awardIds.length === 0) return;
      await api.markAwardsSeen(awardIds);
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
  {
    id: "first-anchor",
    title: "First Anchor",
    tier: "one-off",
    icon: AnchorIcon,
    detail: "Your first session",
  },
  {
    id: "game-plan",
    title: "Game Plan",
    tier: "one-off",
    icon: CheckListIcon,
    detail: "You planned first",
  },
  {
    id: "screen-time",
    title: "Screen Time, Well Spent",
    tier: "one-off",
    icon: ComputerCheckIcon,
    detail: "25 focused minutes",
  },
];
