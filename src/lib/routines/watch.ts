import type { RoutineOccurrence } from "./occurrences";

/**
 * Catching up while the app stays open (PRD 9.11). Catch-up otherwise runs
 * when the app opens, so a tab left open all day would never log the
 * occurrences that closed while it sat there. The watcher checks on a quiet
 * interval while the tab is visible, and whenever it becomes visible again;
 * the page shows the returned misses as "You missed …" (PRD 9.12).
 */

/** How often an open tab checks for occurrences that closed. */
export const MISSED_CHECK_INTERVAL_MS = 5 * 60_000;

/** The part of `document` the watcher reads; tests pass a stand-in. */
export interface VisibilitySource {
  readonly visibilityState: string;
  addEventListener(type: string, listener: EventListener): void;
  removeEventListener(type: string, listener: EventListener): void;
}

export interface MissedWatchOptions {
  /** Usually `api.catchUpMissed`. */
  catchUp: () => Promise<RoutineOccurrence[]>;
  /** Called with a non-empty batch of occurrences just logged as missed. */
  onMissed: (missed: RoutineOccurrence[]) => void;
  intervalMs?: number;
  /** Defaults to `document` when there is one. */
  visibility?: VisibilitySource | null;
}

/**
 * Starts the periodic and visibility-change catch-up. Returns a stop function
 * that removes both; the caller runs it on unmount. Checks never overlap, and
 * a failed catch-up is swallowed so the next tick can retry.
 */
export function watchMissedOccurrences(options: MissedWatchOptions): () => void {
  let running = false;

  const run = async (): Promise<void> => {
    if (running) return;
    running = true;
    try {
      const missed = await options.catchUp();
      if (missed.length > 0) options.onMissed(missed);
    } catch {
      // A failed catch-up is retried on the next tick; entries are idempotent.
    } finally {
      running = false;
    }
  };

  const visibility =
    options.visibility === undefined
      ? typeof document === "undefined"
        ? null
        : document
      : options.visibility;

  const timer = setInterval(() => {
    // A hidden tab has nothing to show and is throttled anyway; the visibility
    // handler catches up as soon as it is visible again.
    if (visibility?.visibilityState === "hidden") return;
    void run();
  }, options.intervalMs ?? MISSED_CHECK_INTERVAL_MS);

  const onVisibility = () => {
    if (visibility?.visibilityState === "visible") void run();
  };
  visibility?.addEventListener("visibilitychange", onVisibility);

  return () => {
    clearInterval(timer);
    visibility?.removeEventListener("visibilitychange", onVisibility);
  };
}
