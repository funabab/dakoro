import { useEffect, useState } from "react";
import { type DashboardSnapshot, EMPTY_SNAPSHOT, loadDashboard } from "./data";

interface DashboardState {
  uid: string | null;
  today: string;
  snapshot: DashboardSnapshot;
  error: boolean;
}

/**
 * The dashboard's data for one account and day (PRD 9.3). Each source is a
 * small typed read in `data.ts`; until those stores exist they answer with
 * nothing, so the empty states are honest rather than mocked.
 *
 * A failed read keeps the last snapshot and marks the state as a problem; the
 * screen shows the empty states rather than a dead page. A late answer for a
 * previous account or day is dropped.
 */
export function useDashboardData(uid: string | null, today: string) {
  const [state, setState] = useState<DashboardState>({
    uid,
    today,
    snapshot: EMPTY_SNAPSHOT,
    error: false,
  });

  useEffect(() => {
    if (!uid) {
      setState({ uid: null, today, snapshot: EMPTY_SNAPSHOT, error: false });
      return;
    }
    let live = true;
    loadDashboard(uid, today).then(
      (snapshot) => {
        if (live) setState({ uid, today, snapshot, error: false });
      },
      (error: unknown) => {
        console.error("Dakoro couldn't load the dashboard.", error);
        if (live) setState({ uid, today, snapshot: EMPTY_SNAPSHOT, error: true });
      },
    );
    return () => {
      live = false;
    };
  }, [uid, today]);

  // A state from another account or day is loading: never show its numbers.
  const fresh = state.uid === uid && state.today === today;
  return {
    snapshot: fresh ? state.snapshot : EMPTY_SNAPSHOT,
    error: fresh ? state.error : false,
  };
}
