import { useEffect, useState } from "react";
import { type DashboardSnapshot, EMPTY_SNAPSHOT, loadDashboard } from "./data";

interface DashboardState {
  uid: string | null;
  today: string;
  snapshot: DashboardSnapshot;
}

/**
 * The dashboard's data for one account and day (PRD 9.3). Each source is a
 * small typed read in `data.ts`; until those stores exist they answer with
 * nothing, so the empty states are honest rather than mocked.
 *
 * A failed read shows the empty snapshot and logs the problem; the screen
 * shows its empty states rather than a dead page, and never the previous
 * account's or day's numbers. A late answer for those is dropped.
 */
export function useDashboardData(uid: string | null, today: string) {
  const [state, setState] = useState<DashboardState>({
    uid,
    today,
    snapshot: EMPTY_SNAPSHOT,
  });

  useEffect(() => {
    if (!uid) {
      setState({ uid: null, today, snapshot: EMPTY_SNAPSHOT });
      return;
    }
    let live = true;
    loadDashboard(uid, today).then(
      (snapshot) => {
        if (live) setState({ uid, today, snapshot });
      },
      (error: unknown) => {
        console.error("Dakoro couldn't load the dashboard.", error);
        if (live) setState({ uid, today, snapshot: EMPTY_SNAPSHOT });
      },
    );
    return () => {
      live = false;
    };
  }, [uid, today]);

  // A state from another account or day is loading: never show its numbers.
  const fresh = state.uid === uid && state.today === today;
  return { snapshot: fresh ? state.snapshot : EMPTY_SNAPSHOT };
}
