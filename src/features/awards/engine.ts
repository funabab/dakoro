import type { ProgressApi } from "~/lib/progress";
import { appProgressApi } from "../../lib/clock";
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
  /**
   * Logs a saved session that can't earn anything: one that ended
   * Interrupted or with a technical issue (PRD 9.12). Awards are not
   * evaluated, because nothing changed that an award counts.
   */
  log(sessionId: string): Promise<void>;
  /** Awards earned outside a session that the dashboard has not shown yet. */
  unseen(uid: string): Promise<readonly EarnedAward[]>;
  /** Called when the user dismisses a card or finishes the carousel. */
  markSeen(awardIds: readonly string[]): Promise<void>;
}

/** The progress calls the seam needs; a test can pass a fake-backed API. */
export type AwardProgressApi = Pick<
  ProgressApi,
  "evaluateAwards" | "readAwards" | "markAwardsSeen" | "recordSessionActivity"
>;

/**
 * Awards being marked seen, shared by every engine on the page: how many
 * marks are on their way for each id. They are left out of what is unseen
 * from the moment Done is pressed, without waiting for the server, because
 * a write does not settle while the browser is offline and a read that
 * waited for it would hang the dashboard until the connection came back.
 */
const marking = new Map<string, number>();

function holdMarks(ids: readonly string[], by: 1 | -1): void {
  for (const id of ids) {
    const left = (marking.get(id) ?? 0) + by;
    if (left > 0) marking.set(id, left);
    else marking.delete(id);
  }
}

/**
 * The real engine over the progress API. `evaluateAwards` both logs the
 * finished session once and writes the awards it earned, so a repeated
 * call celebrates nothing new; the dashboard reads the stored unseen ones.
 * The API is asked for on each call, so it is always on the app's trusted
 * clock and the developers' award minimum (`appProgressApi`).
 */
export function createDefaultAwardEngine(
  getApi: AwardProgressApi | (() => AwardProgressApi) = appProgressApi,
): AwardEngine {
  const api = (): AwardProgressApi => (typeof getApi === "function" ? getApi() : getApi);
  return {
    async session(sessionId) {
      const evaluation = await api().evaluateAwards({ kind: "session", sessionId });
      const earned = evaluation.celebrated.map((award) =>
        earnedAward(award.awardId, award.tier, award.title),
      );
      // The app-open check can still be running when a short session ends,
      // and whichever check stores an award first is the one told about it.
      // So the session's moment also takes every award nobody has been shown
      // yet: what this session earned is celebrated here, whoever stored it,
      // and the screen marks all of them seen.
      const shown = new Set(earned.map((award) => award.id));
      const stored = await api()
        .readAwards()
        .catch(() => []);
      const waiting = stored
        .filter((award) => award.unseen && !shown.has(award.id) && !marking.has(award.id))
        .map((award) => earnedAward(award.id, award.tier, award.title));
      return [...earned, ...waiting];
    },
    async log(sessionId) {
      await api().recordSessionActivity(sessionId);
    },
    async unseen() {
      // Done marks awards seen without waiting for the write. A dashboard
      // opened a moment later must not celebrate them twice, so anything
      // being marked is left out here.
      const awards = await api().readAwards();
      return awards
        .filter((award) => award.unseen && !marking.has(award.id))
        .map((award) => earnedAward(award.id, award.tier, award.title));
    },
    async markSeen(awardIds) {
      if (awardIds.length === 0) return;
      holdMarks(awardIds, 1);
      try {
        await api().markAwardsSeen(awardIds);
      } finally {
        // Saved: the record says seen. Failed: they are unseen again and the
        // dashboard offers them once more.
        holdMarks(awardIds, -1);
      }
    },
  };
}
