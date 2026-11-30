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
  /** Test seam: the sources, and what starts the app-open sequence. */
  sources?: DashboardSources;
  whenOpened?: () => Promise<unknown>;
}

/**
 * The dashboard's data for one account (PRD 9.3). The lists are read at
 * once, as soon as the account is known, and shown as soon as their own data
 * is in. They are read again when the app-open sequence finishes (the
 * trusted time, missed occurrences, then awards), so occurrences that open
 * marked missed leave the list and awards it earned get their card.
 *
 * The lists used to wait for that whole sequence before their own read even
 * started: on a fresh load against the real backend they took about nine
 * seconds while everything else was usable (review). Nothing they show needs
 * the sequence first. Until the trusted time is in, "today" comes from the
 * device's clock, exactly as the greeting's does; the second read corrects
 * it in the rare case the two disagree.
 *
 * `loading` is the first read; a later read (a skip, the connection coming
 * back, a new award check) keeps what is on screen until its answer lands.
 * `error` means the read failed: the screen says so and offers a retry, and
 * never shows another account's numbers. A late answer for an account that
 * has since changed is dropped, and so is an older read's answer that lands
 * after a newer one's.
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
  // The latest opener is used, but its identity never restarts the read.
  const open = useRef(whenOpened);
  open.current = whenOpened;
  // Reads are numbered: the first one may still be on its way when the
  // app-open sequence finishes and starts the second. Whichever lands is
  // shown, unless a newer one already has been.
  const reads = useRef({ started: 0, landed: 0 });
  const scope = useRef<{ uid: string | null; sources: DashboardSources | null }>({
    uid: null,
    sources: null,
  });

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
    setState((previous) =>
      previous.uid === uid && previous.snapshot
        ? previous
        : { uid, status: "loading", snapshot: null },
    );
    if (scope.current.uid !== uid || scope.current.sources !== sources) {
      scope.current = { uid, sources };
      reads.current = { started: 0, landed: 0 };
    }
    // Start (or join) the app-open sequence, without waiting for it. When
    // it finishes, `opened` changes and this effect reads again.
    const opening = open.current ?? (() => ensureAppOpen(uid, timeZone));
    void Promise.resolve()
      .then(opening)
      .catch(() => undefined);

    reads.current.started += 1;
    const mine = reads.current.started;
    const current = () => scope.current.uid === uid && scope.current.sources === sources;
    loadDashboard(uid, sources).then(
      (snapshot) => {
        if (!current() || mine < reads.current.landed) return;
        reads.current.landed = mine;
        setState({ uid, status: "ready", snapshot });
      },
      (error: unknown) => {
        console.error("Dakoro couldn't load the dashboard.", error);
        // A newer read is on its way or already in: it has the last word.
        if (!current() || mine < reads.current.started) return;
        setState({ uid, status: "error", snapshot: null });
      },
    );
  }, [uid, timeZone, sources, attempt, opened]);

  const reload = useCallback(() => setAttempt((count) => count + 1), []);

  // An award another tab was showing may be free to celebrate here now.
  useEffect(() => awards.onRecheck?.(reload), [awards, reload]);

  // A state from another account is loading: never show its numbers.
  const fresh = state.uid === uid;
  const today = todayIn(sources?.now() ?? appClock.now(), timeZone);
  return {
    status: fresh ? state.status : ("loading" as const),
    snapshot: (fresh ? state.snapshot : null) ?? emptySnapshot(today),
    reload,
  };
}
