import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { env } from "~/config/runtime";
import { todayIn } from "~/lib/progress";
import { appClock, appProgressApi } from "../../lib/clock";
import { type AwardEngine, createDefaultAwardEngine } from "../awards/engine";
import { createAppRoutineApi } from "../routines/data";
import { ensureAppOpen, useAppOpenVersion } from "../shell/app-open";
import {
  type DashboardSnapshot,
  type DashboardSources,
  emptySnapshot,
  loadDashboard,
} from "./data";

/** One stable default engine, so the effect never re-runs on a new object. */
const DEFAULT_AWARDS = createDefaultAwardEngine();

export type DashboardStatus = "loading" | "ready" | "error";

interface DashboardState {
  uid: string | null;
  status: DashboardStatus;
  snapshot: DashboardSnapshot | null;
}

export interface DashboardDataOptions {
  uid: string | null;
  /** The user's recorded IANA zone (PRD 9.2). */
  timeZone: string;
  awards?: AwardEngine;
  /** Test seam: the sources and the app-open wait, already built. */
  sources?: DashboardSources;
  whenOpened?: () => Promise<unknown>;
}

/**
 * The dashboard's data for one account (PRD 9.3). It waits for the app-open
 * sequence (missed occurrences, then awards), so the unseen awards it reads
 * include the ones that open just earned, then loads every source together.
 *
 * `loading` is the first read; a later read (a skip, the connection coming
 * back, a new award check) keeps what is on screen until its answer lands.
 * `error` means the read failed: the screen says so and offers a retry, and
 * never shows another account's numbers. A late answer for an account that
 * has since changed is dropped.
 */
export function useDashboardData({
  uid,
  timeZone,
  awards = DEFAULT_AWARDS,
  sources: injected,
  whenOpened,
}: DashboardDataOptions) {
  const [state, setState] = useState<DashboardState>({ uid, status: "loading", snapshot: null });
  const [attempt, setAttempt] = useState(0);
  const opened = useAppOpenVersion();
  // The latest wait is used, but its identity never restarts the read.
  const wait = useRef(whenOpened);
  wait.current = whenOpened;

  const sources = useMemo<DashboardSources | null>(() => {
    if (injected) return injected;
    if (!uid) return null;
    return {
      progress: appProgressApi(),
      routines: createAppRoutineApi(uid, timeZone),
      awards,
      now: appClock.now,
      timeZone,
      joinWindowMinutes: env.VITE_JOIN_WINDOW_MINUTES,
    };
  }, [injected, uid, timeZone, awards]);

  // `attempt` and `opened` hold no value in the body: they re-run the read.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reload triggers
  useEffect(() => {
    if (!uid || !sources) {
      setState({ uid: null, status: "ready", snapshot: null });
      return;
    }
    let live = true;
    setState((previous) =>
      previous.uid === uid && previous.snapshot
        ? previous
        : { uid, status: "loading", snapshot: null },
    );
    const opening = wait.current ?? (() => ensureAppOpen(uid, timeZone));
    Promise.resolve()
      .then(opening)
      .catch(() => undefined)
      .then(() => loadDashboard(uid, sources))
      .then(
        (snapshot) => {
          if (live) setState({ uid, status: "ready", snapshot });
        },
        (error: unknown) => {
          console.error("Dakoro couldn't load the dashboard.", error);
          if (live) setState({ uid, status: "error", snapshot: null });
        },
      );
    return () => {
      live = false;
    };
  }, [uid, timeZone, sources, attempt, opened]);

  const reload = useCallback(() => setAttempt((count) => count + 1), []);

  // A state from another account is loading: never show its numbers.
  const fresh = state.uid === uid;
  const today = todayIn(sources?.now() ?? appClock.now(), timeZone);
  return {
    status: fresh ? state.status : ("loading" as const),
    snapshot: (fresh ? state.snapshot : null) ?? emptySnapshot(today),
    reload,
  };
}
