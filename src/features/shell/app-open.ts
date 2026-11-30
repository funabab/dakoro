import { useEffect, useRef, useSyncExternalStore } from "react";
import type { ProgressApi } from "~/lib/progress";
import type { RoutineApi } from "~/lib/routines/api";
import { appClock, appProgressApi } from "../../lib/clock";
import { createAppRoutineApi } from "../routines/data";

/**
 * What happens each time the app opens, and again when the connection
 * returns (PRD 9.3, 9.11, 9.18): the trusted clock is synced, every routine
 * occurrence whose join window closed while the app was away is logged as
 * missed, and only then are awards evaluated, so an award that depends on
 * routines (Never Miss, Routine Builder) sees the misses first. Awards earned
 * outside a session (Creature of Habit, Safe Harbour, Meet Buddy and the
 * like) are written here and celebrated on the dashboard.
 *
 * Every step is idempotent: missed entries have ids made from the routine and
 * the start, award records only move forward, and the store skips a write
 * that already landed. Running twice, in two tabs or after a failure, changes
 * nothing the first run did. Without a trusted time nothing is recorded.
 */
export interface AppOpenSteps {
  syncClock: () => Promise<unknown>;
  clockSynced: () => boolean;
  catchUpMissed: RoutineApi["catchUpMissed"];
  evaluateAwards: ProgressApi["evaluateAwards"];
}

export type AppOpenResult = "done" | "no-trusted-time";

/** The sequence itself, with every side effect passed in. */
export async function runAppOpen(steps: AppOpenSteps): Promise<AppOpenResult> {
  await steps.syncClock();
  if (!steps.clockSynced()) return "no-trusted-time";
  // A failed catch-up must not stop the awards check; the next open retries
  // the misses, and their ids keep a retry from duplicating any.
  await steps.catchUpMissed().catch((error: unknown) => {
    console.warn("Dakoro couldn't catch up on missed routines.", error);
  });
  await steps.evaluateAwards({ kind: "app-open" }).catch((error: unknown) => {
    console.warn("Dakoro couldn't check for new awards.", error);
  });
  return "done";
}

interface OpenState {
  uid: string;
  running: Promise<AppOpenResult>;
  result: AppOpenResult | null;
}

let state: OpenState | null = null;
let version = 0;
const listeners = new Set<() => void>();

function changed() {
  version += 1;
  for (const listener of listeners) listener();
}

function defaultSteps(uid: string, timeZone: string): AppOpenSteps {
  const routines = createAppRoutineApi(uid, timeZone);
  return {
    syncClock: appClock.sync,
    clockSynced: appClock.isSynced,
    catchUpMissed: () => routines.catchUpMissed(),
    evaluateAwards: (trigger) => appProgressApi().evaluateAwards(trigger),
  };
}

/**
 * Runs the app-open sequence once per account and page load, and returns the
 * same promise to every caller, so the dashboard can wait for it before it
 * reads the unseen awards. `again` starts a fresh run (the connection
 * returned, or a run had no trusted time); it never overlaps a running one.
 */
export function ensureAppOpen(
  uid: string,
  timeZone: string,
  options: { again?: boolean; steps?: AppOpenSteps } = {},
): Promise<AppOpenResult> {
  if (state && state.uid === uid) {
    const settled = state.result !== null;
    const retry = settled && (options.again || state.result === "no-trusted-time");
    if (!retry) return state.running;
  }
  const next: OpenState = {
    uid,
    result: null,
    running: Promise.resolve("done"),
  };
  next.running = runAppOpen(options.steps ?? defaultSteps(uid, timeZone))
    .catch((error: unknown): AppOpenResult => {
      console.warn("Dakoro couldn't finish its app-open checks.", error);
      return "no-trusted-time";
    })
    .then((result) => {
      next.result = result;
      if (state === next) changed();
      return result;
    });
  state = next;
  return next.running;
}

/** Asks for another awards check after something outside a session changed. */
export async function recheckAwards(): Promise<void> {
  await appProgressApi()
    .evaluateAwards({ kind: "manual" })
    .catch((error: unknown) => {
      console.warn("Dakoro couldn't check for new awards.", error);
    });
  changed();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Changes whenever a run finishes, so a screen can read its data again. */
export function useAppOpenVersion(): number {
  return useSyncExternalStore(
    subscribe,
    () => version,
    () => version,
  );
}

/**
 * Keeps the sequence going for the signed-in app: once when the account's
 * app opens, and again each time the browser comes back online (PRD 9.18).
 */
export function useAppOpen({
  uid,
  timeZone,
  online,
  enabled = true,
}: {
  uid: string | null;
  timeZone: string;
  online: boolean;
  enabled?: boolean;
}): void {
  const wasOnline = useRef(online);
  useEffect(() => {
    const returned = online && !wasOnline.current;
    wasOnline.current = online;
    if (!uid || !enabled || !online) return;
    void ensureAppOpen(uid, timeZone, { again: returned });
  }, [uid, timeZone, online, enabled]);
}
