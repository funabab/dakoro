import { useCallback, useEffect, useRef, useState } from "react";
import type { RoutineApi, RoutineListing } from "~/lib/routines/api";
import { watchMissedOccurrences } from "~/lib/routines/watch";

export type RoutinesStatus = "loading" | "ready" | "error";

export interface RoutinesData {
  status: RoutinesStatus;
  /** Live routines in the order the page shows them. */
  listings: readonly RoutineListing[];
  /** What to say when the list couldn't be read; null otherwise. */
  error: string | null;
  /** Reads the list again, after a save, a skip, a delete or a catch-up. */
  refresh: () => Promise<void>;
}

const NO_SYNC = async () => undefined;

/**
 * The routines page's data (PRD 9.11): catch up on occurrences that closed
 * while the app was away, then list each live routine with its next
 * occurrence and the skip or miss before it. The catch-up watcher keeps a
 * tab that stays open honest, and coming back online syncs the trusted clock
 * and reads again (PRD 9.18).
 *
 * `syncClock` is the trusted clock's sync; it runs before the first read so
 * "due now" and today's day are the server's, not the device's.
 */
export function useRoutines({
  api,
  online,
  syncClock = NO_SYNC,
}: {
  api: RoutineApi;
  online: boolean;
  syncClock?: () => Promise<unknown>;
}): RoutinesData {
  const [state, setState] = useState<{
    status: RoutinesStatus;
    listings: readonly RoutineListing[];
    error: string | null;
  }>({ status: "loading", listings: [], error: null });
  const request = useRef(0);
  const live = useRef(true);
  const wasOnline = useRef(online);
  // A caller's inline sync function must not restart the first read on every
  // render; the latest one is used, but its identity never matters.
  const sync = useRef(syncClock);
  sync.current = syncClock;

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const load = useCallback(
    async (showLoading = false) => {
      const id = ++request.current;
      if (showLoading) {
        setState((previous) => ({ ...previous, status: "loading", error: null }));
      }
      try {
        // A catch-up failure must not hide the routines already on screen;
        // the next open or watcher tick retries the misses.
        await api.catchUpMissed().catch((error: unknown) => {
          console.warn("Dakoro couldn't catch up on missed routines.", error);
        });
        const listings = await api.listRoutineListings();
        if (live.current && id === request.current) {
          setState({ status: "ready", listings, error: null });
        }
      } catch (error) {
        console.error("Dakoro couldn't load the routines.", error);
        if (live.current && id === request.current) {
          setState((previous) => ({
            status: "error",
            listings: previous.listings,
            error: "Couldn't load your routines.",
          }));
        }
      }
    },
    [api],
  );

  // The first read waits for the clock, so nothing says "due now" from a
  // device clock that may be wrong (TECH-STACK 8.1).
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await sync.current();
      if (!cancelled) await load(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [load]);

  // Coming back from offline is a new look at the clock and the list.
  useEffect(() => {
    const returned = online && !wasOnline.current;
    wasOnline.current = online;
    if (!returned) return;
    void (async () => {
      await sync.current();
      await load();
    })();
  }, [online, load]);

  // A tab left open catches up every five minutes and when it becomes
  // visible again; only occurrences it actually logged refresh the list.
  useEffect(() => {
    if (!online) return;
    return watchMissedOccurrences({
      catchUp: () => api.catchUpMissed(),
      onMissed: () => {
        void load();
      },
    });
  }, [api, online, load]);

  // Coming back to the tab is a good moment to re-check the server's time;
  // once a minute is enough, and the read is shared with the watcher's.
  useEffect(() => {
    let last = 0;
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      const at = Date.now();
      if (at - last < 60_000) return;
      last = at;
      void (async () => {
        await sync.current();
        await load();
      })();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

  const refresh = useCallback(() => load(), [load]);

  return { ...state, refresh };
}
