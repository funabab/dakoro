import { useEffect, useState } from "react";
import { type AwardEngine, createDefaultAwardEngine } from "../awards/engine";
import { type DashboardSnapshot, EMPTY_SNAPSHOT, loadDashboard } from "./data";

/** One stable default engine, so the effect never re-runs on a new object. */
const DEFAULT_AWARDS = createDefaultAwardEngine();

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
export function useDashboardData(
  uid: string | null,
  today: string,
  awards: AwardEngine = DEFAULT_AWARDS,
) {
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
    loadDashboard(uid, today, awards).then(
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
  }, [uid, today, awards]);

  // A state from another account or day is loading: never show its numbers.
  const fresh = state.uid === uid && state.today === today;
  return { snapshot: fresh ? state.snapshot : EMPTY_SNAPSHOT };
}
