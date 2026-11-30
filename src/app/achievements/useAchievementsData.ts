import { useCallback, useEffect, useState } from "react";
import type { AwardHistory, AwardView, ProgressApi } from "~/lib/progress";
import { readAwardHistory, readAwards } from "~/lib/progress";

type AchievementsApi = Pick<ProgressApi, "readAwards" | "readAwardHistory">;

const DEFAULT_API: AchievementsApi = { readAwards, readAwardHistory };

interface AchievementsState {
  uid: string | null;
  status: "loading" | "ready" | "error";
  awards: AwardView[];
  history: AwardHistory;
}

const NO_HISTORY: AwardHistory = { timeZone: "UTC", items: [] };

/**
 * The Achievements screen's data (PRD 9.14): all 28 awards, locked ones
 * included, and the day each tier was reached. Both reads go through the
 * progress API; a failed read shows the page's error state, never a shelf
 * that pretends nothing has been earned. A late answer for another account
 * is dropped.
 */
export function useAchievementsData(uid: string | null, api: AchievementsApi = DEFAULT_API) {
  const [state, setState] = useState<AchievementsState>({
    uid,
    status: uid ? "loading" : "ready",
    awards: [],
    history: NO_HISTORY,
  });
  const [attempt, setAttempt] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` is the retry trigger
  useEffect(() => {
    if (!uid) {
      setState({ uid: null, status: "ready", awards: [], history: NO_HISTORY });
      return;
    }
    let live = true;
    setState({ uid, status: "loading", awards: [], history: NO_HISTORY });
    Promise.all([api.readAwards(), api.readAwardHistory()]).then(
      ([awards, history]) => {
        if (live) setState({ uid, status: "ready", awards, history });
      },
      (error: unknown) => {
        console.error("Dakoro couldn't load the awards.", error);
        if (live) setState({ uid, status: "error", awards: [], history: NO_HISTORY });
      },
    );
    return () => {
      live = false;
    };
  }, [uid, api, attempt]);

  const retry = useCallback(() => setAttempt((count) => count + 1), []);

  const fresh = state.uid === uid;
  return {
    status: fresh ? state.status : "loading",
    awards: fresh ? state.awards : [],
    history: fresh ? state.history : NO_HISTORY,
    retry,
  };
}
