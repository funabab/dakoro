import type { ProgressApi } from "~/lib/progress";
import { AWARD_CLAIM_LEASE_MS } from "~/lib/progress/api";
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
  /**
   * Tells a screen to ask for the unseen awards again: another tab held
   * some of them, and its claim has had time to lapse.
   */
  onRecheck?(listener: () => void): () => void;
}

/** The progress calls the seam needs; a test can pass a fake-backed API. */
export type AwardProgressApi = Pick<
  ProgressApi,
  "evaluateAwards" | "readAwards" | "markAwardsSeen" | "recordSessionActivity" | "claimAwards"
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
 * One celebration per award, across tabs and devices (PRD 9.14).
 *
 * Before a tab shows an unseen award, on the dashboard's card or in a
 * session's awards moment, it claims it: a transaction on the award's record
 * that only one tab can win. The others leave that award out. The tab that
 * holds it renews the claim while the award is still unseen, and marking it
 * seen ends the matter for everyone. A tab that is closed stops renewing, so
 * after the lease another tab takes the award over and it is still
 * celebrated; a tab that lost asks again once that time has passed.
 *
 * Before this, every tab read "unseen" for itself: a second tab showed the
 * award card while a session in the first was about to celebrate the same
 * award (review).
 *
 * The claim needs the server. Offline, or when it fails or does not answer
 * in a few seconds, the awards are shown anyway: a celebration shown twice
 * is a smaller fault than one never shown, or a dashboard that waits.
 */
const CLAIM_RENEW_MS = Math.round(AWARD_CLAIM_LEASE_MS / 3);
const CLAIM_TIMEOUT_MS = 4000;
const TAB_KEY = "dakoro.tab";

let tab: string | null = null;

/**
 * This tab's name in a claim. It is kept for the tab's lifetime, so a
 * reload still holds what it held; another tab gets another name.
 */
function tabId(): string {
  if (tab) return tab;
  let id: string | null = null;
  try {
    id = sessionStorage.getItem(TAB_KEY);
    if (!id || id.length < 8 || id.length > 64) {
      id = crypto.randomUUID();
      sessionStorage.setItem(TAB_KEY, id);
    }
  } catch {
    // No session storage (private mode, a test): a name for this load only.
  }
  tab = id ?? crypto.randomUUID();
  return tab;
}

/** Awards this tab holds and has not marked seen yet. */
const held = new Set<string>();
let renewing: ReturnType<typeof setInterval> | null = null;
let recheck: ReturnType<typeof setTimeout> | null = null;
const recheckListeners = new Set<() => void>();

function stopRenewing(): void {
  if (renewing) clearInterval(renewing);
  renewing = null;
}

function keepRenewing(api: () => AwardProgressApi): void {
  if (renewing || held.size === 0) return;
  renewing = setInterval(() => {
    if (held.size === 0) {
      stopRenewing();
      return;
    }
    api()
      .claimAwards([...held], tabId())
      .then((still) => {
        // Seen elsewhere, or taken over after a long sleep: let go of it.
        const kept = new Set(still);
        for (const id of held) if (!kept.has(id)) held.delete(id);
        if (held.size === 0) stopRenewing();
      })
      .catch(() => undefined);
  }, CLAIM_RENEW_MS);
}

/** Another tab holds some awards: ask again once its claim could have lapsed. */
function recheckLater(): void {
  if (recheck || recheckListeners.size === 0) return;
  recheck = setTimeout(() => {
    recheck = null;
    for (const listener of recheckListeners) listener();
  }, AWARD_CLAIM_LEASE_MS + 5000);
}

function within<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("The award claim took too long.")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

let claiming: Promise<unknown> = Promise.resolve();

/** The awards out of `awards` that this tab may celebrate. */
async function claim(
  api: () => AwardProgressApi,
  awards: readonly EarnedAward[],
): Promise<readonly EarnedAward[]> {
  if (awards.length === 0) return awards;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return awards;
  try {
    const ids = awards.map((award) => award.id);
    // One claim at a time per page: the dashboard reads twice on a fresh
    // load, and two transactions over the same records would only make the
    // second one retry.
    const asking = claiming.then(() => api().claimAwards(ids, tabId()));
    claiming = asking.catch(() => undefined);
    const mine = new Set(await within(asking, CLAIM_TIMEOUT_MS));
    for (const id of mine) held.add(id);
    keepRenewing(api);
    if (mine.size < awards.length) recheckLater();
    return awards.filter((award) => mine.has(award.id));
  } catch (error) {
    console.warn("Dakoro couldn't claim the awards to celebrate; showing them anyway.", error);
    return awards;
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
      // Only what this tab wins is celebrated here: an award another tab is
      // already showing on its dashboard stays there.
      return claim(api, [...earned, ...waiting]);
    },
    async log(sessionId) {
      await api().recordSessionActivity(sessionId);
    },
    async unseen() {
      // Done marks awards seen without waiting for the write. A dashboard
      // opened a moment later must not celebrate them twice, so anything
      // being marked is left out here.
      const awards = await api().readAwards();
      const unseen = awards
        .filter((award) => award.unseen && !marking.has(award.id))
        .map((award) => earnedAward(award.id, award.tier, award.title));
      return claim(api, unseen);
    },
    async markSeen(awardIds) {
      if (awardIds.length === 0) return;
      // Seen ends the claim for everyone; there is nothing left to renew.
      for (const id of awardIds) held.delete(id);
      holdMarks(awardIds, 1);
      try {
        await api().markAwardsSeen(awardIds);
      } finally {
        // Saved: the record says seen. Failed: they are unseen again and the
        // dashboard offers them once more.
        holdMarks(awardIds, -1);
      }
    },
    onRecheck(listener) {
      recheckListeners.add(listener);
      return () => {
        recheckListeners.delete(listener);
        if (recheckListeners.size === 0 && recheck) {
          clearTimeout(recheck);
          recheck = null;
        }
      };
    },
  };
}
