import { useCallback, useEffect, useState } from "react";
import type {
  ActivityItem,
  ActivityPageResult,
  CheckInSummary,
  ProgressApi,
  ProgressSession,
} from "~/lib/progress";
import { readActivity, readCheckIns, readSessions } from "~/lib/progress";

export const ACTIVITY_PAGE_SIZE = 40;

type ActivityApi = Pick<ProgressApi, "readActivity" | "readCheckIns" | "readSessions">;

const DEFAULT_API: ActivityApi = { readActivity, readCheckIns, readSessions };

interface ActivityState {
  uid: string | null;
  status: "loading" | "ready" | "error";
  items: ActivityItem[];
  sessions: ProgressSession[];
  summary: CheckInSummary | null;
  nextBefore: ActivityPageResult["nextBefore"];
  loadingMore: boolean;
  moreFailed: boolean;
}

const EMPTY: Omit<ActivityState, "uid" | "status"> = {
  items: [],
  sessions: [],
  summary: null,
  nextBefore: null,
  loadingMore: false,
  moreFailed: false,
};

/**
 * The Activity screen's data (PRD 9.12, 9.13): the newest page of the log,
 * the check-in days and streak, and every finished session so a row can name
 * its goal and open its record without another read. The Firestore SDK is
 * read through the progress API; a failed read shows the page's error state
 * rather than an empty log that pretends nothing happened.
 *
 * `Show earlier` asks for the next page with the server cursor and appends
 * it below what is on screen, so nothing above moves. A late answer for
 * another account is dropped.
 */
export function useActivityData(uid: string | null, api: ActivityApi = DEFAULT_API) {
  const [state, setState] = useState<ActivityState>({
    uid,
    status: uid ? "loading" : "ready",
    ...EMPTY,
  });
  const [attempt, setAttempt] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` is the retry trigger
  useEffect(() => {
    if (!uid) {
      setState({ uid: null, status: "ready", ...EMPTY });
      return;
    }
    let live = true;
    setState({ uid, status: "loading", ...EMPTY });
    // The screen needs every finished session for goals; hand them to the
    // check-in read so the collection is not read twice.
    api.readSessions().then(
      (sessions) => {
        if (!live) return;
        Promise.all([
          api.readActivity({ limit: ACTIVITY_PAGE_SIZE }),
          api.readCheckIns({ sessions }),
        ]).then(
          ([page, summary]) => {
            if (!live) return;
            setState({
              uid,
              status: "ready",
              items: page.items,
              sessions,
              summary,
              nextBefore: page.nextBefore,
              loadingMore: false,
              moreFailed: false,
            });
          },
          (error: unknown) => {
            console.error("Dakoro couldn't load the activity log.", error);
            if (live) setState({ uid, status: "error", ...EMPTY });
          },
        );
      },
      (error: unknown) => {
        console.error("Dakoro couldn't load the activity log.", error);
        if (live) setState({ uid, status: "error", ...EMPTY });
      },
    );
    return () => {
      live = false;
    };
  }, [uid, api, attempt]);

  const loadEarlier = useCallback(() => {
    if (state.status !== "ready" || state.loadingMore || state.nextBefore === null) return;
    const before = state.nextBefore;
    const owner = state.uid;
    setState((previous) => ({ ...previous, loadingMore: true, moreFailed: false }));
    api.readActivity({ before, limit: ACTIVITY_PAGE_SIZE }).then(
      (page) => {
        setState((current) => {
          if (current.uid !== owner || current.status !== "ready") return current;
          const seen = new Set(current.items.map((item) => item.id));
          return {
            ...current,
            items: [...current.items, ...page.items.filter((item) => !seen.has(item.id))],
            nextBefore: page.nextBefore,
            loadingMore: false,
          };
        });
      },
      (error: unknown) => {
        console.error("Dakoro couldn't load earlier activity.", error);
        setState((current) => ({ ...current, loadingMore: false, moreFailed: true }));
      },
    );
  }, [api, state.status, state.loadingMore, state.nextBefore, state.uid]);

  const retry = useCallback(() => setAttempt((count) => count + 1), []);

  const fresh = state.uid === uid;
  return {
    status: fresh ? state.status : "loading",
    items: fresh ? state.items : [],
    sessions: fresh ? state.sessions : [],
    summary: fresh ? state.summary : null,
    nextBefore: fresh ? state.nextBefore : null,
    loadingMore: fresh ? state.loadingMore : false,
    moreFailed: fresh ? state.moreFailed : false,
    loadEarlier,
    retry,
  };
}
