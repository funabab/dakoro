/**
 * The session timer clock (TECH-STACK 5.1, 7.3).
 *
 * XState delays use the page's `setTimeout` by default, and Chrome cuts that
 * to one tick a minute (or freezes it) after five hidden minutes. A dedicated
 * Worker keeps nearly all of its timers in a hidden tab, so every session
 * delay runs there instead. The clock is deadline-based: each timer keeps the
 * moment it is due, and a late wake still fires every overdue timer at once.
 * It never drops one or re-arms it from the late time. A Worker can still
 * stall for tens of seconds in a frozen tab; the 180s heartbeat timeout
 * covers it, so do not lower that timeout to compensate.
 *
 * Where Workers are unavailable (Vitest's jsdom, a blocked blob URL), the
 * clock falls back to the page's timers. A Worker can also fail after it is
 * created: a CSP-blocked blob Worker fires an async `error` instead of
 * throwing. The clock then moves every pending callback onto page timers with
 * its remaining deadline and keeps scheduling there, because a clock that
 * silently never fires is worse than a throttled one. Any future content
 * security policy must allow `worker-src blob:` (TECH-STACK 5.1).
 * Tests inject XState's `SimulatedClock` instead.
 */

/** The part of XState's `Clock` the session needs. */
export interface TimerClock {
  setTimeout(callback: () => void, delayMs: number): number;
  clearTimeout(id: number): void;
}

export interface WorkerClock extends TimerClock {
  /** Stops the Worker (or the fallback timers) and drops pending callbacks. */
  dispose(): void;
}

export interface ClockWorker {
  onmessage: ((event: { data: unknown }) => void) | null;
  /** Fired asynchronously when the Worker fails after it was created. */
  onerror: ((event: unknown) => void) | null;
  postMessage(message: unknown): void;
  terminate(): void;
}

export interface WorkerClockEnvironment {
  createWorker?: (url: string) => ClockWorker;
  createObjectUrl?: (blob: Blob) => string;
  revokeObjectUrl?: (url: string) => void;
  /** Page time, so a fallback keeps the remaining part of a deadline. */
  now?: () => number;
}

/** The Worker global's shape, so the Worker body can be unit-tested. */
export interface ClockWorkerScope {
  onmessage: ((event: { data: unknown }) => void) | null;
  postMessage(message: unknown): void;
  close(): void;
}

interface WorkerMessage {
  type?: unknown;
  id?: unknown;
  delayMs?: unknown;
}

/**
 * The Worker body. It must only use its own parameters and Web Worker
 * globals: the app stringifies this function into the Worker source below.
 * Keeping it a function lets the unit tests drive the real deadline logic
 * with a fake scope and a controllable clock.
 */
export function clockWorkerMain(
  scope: ClockWorkerScope,
  now: () => number,
  setTimer: (callback: () => void, delayMs: number) => unknown,
  clearTimer: (handle: unknown) => void,
): void {
  /** Timer id to its due time, by `performance.now()` inside the Worker. */
  const timers = new Map<number, number>();
  let wake: unknown = null;

  function schedule(): void {
    if (wake !== null) {
      clearTimer(wake);
      wake = null;
    }
    let next: number | null = null;
    for (const due of timers.values()) {
      if (next === null || due < next) next = due;
    }
    if (next === null) return;
    wake = setTimer(fire, Math.max(0, next - now()));
  }

  function fire(): void {
    wake = null;
    const current = now();
    const due: Array<[number, number]> = [];
    for (const [id, at] of timers) {
      if (at <= current) due.push([id, at]);
    }
    // A late wake can have several timers due at once; fire them in deadline
    // order. Map iteration alone would use insertion order, which can be
    // wrong after a stall.
    due.sort(([leftId, leftAt], [rightId, rightAt]) => leftAt - rightAt || leftId - rightId);
    for (const [id] of due) {
      timers.delete(id);
      scope.postMessage({ type: "fire", id });
    }
    schedule();
  }

  scope.onmessage = (event) => {
    const message = event?.data as WorkerMessage | null | undefined;
    if (message === null || typeof message !== "object") return;
    if (
      message.type === "schedule" &&
      typeof message.id === "number" &&
      typeof message.delayMs === "number"
    ) {
      timers.set(message.id, now() + Math.max(0, message.delayMs));
      schedule();
      return;
    }
    if (message.type === "cancel" && typeof message.id === "number") {
      timers.delete(message.id);
      schedule();
      return;
    }
    if (message.type === "stop") {
      timers.clear();
      if (wake !== null) clearTimer(wake);
      wake = null;
      scope.onmessage = null;
      scope.close();
    }
  };
}

/**
 * The Worker source: the body above bound to the Worker's globals. `now` is
 * the Worker's own `performance.now()`; a dedicated Worker's time origin
 * differs from the page's, so only relative delays cross the boundary.
 */
export const CLOCK_WORKER_SOURCE = `(${clockWorkerMain.toString()})(self, () => performance.now(), (callback, delayMs) => setTimeout(callback, delayMs), (handle) => clearTimeout(handle));`;

/**
 * The page-timer clock: the Worker clock's fallback, and the clock the fake
 * session scenarios use so a test's installed page clock can drive them
 * (Playwright's clock does not reach into a Worker).
 */
export function createPageClock(): WorkerClock {
  const timers = new Map<number, ReturnType<typeof setTimeout>>();
  let nextId = 1;
  let disposed = false;

  return {
    setTimeout(callback, delayMs) {
      const id = nextId++;
      if (disposed) return id;
      const handle = setTimeout(
        () => {
          timers.delete(id);
          callback();
        },
        Math.max(0, delayMs),
      );
      timers.set(id, handle);
      return id;
    },
    clearTimeout(id) {
      const handle = timers.get(id);
      if (handle !== undefined) clearTimeout(handle);
      timers.delete(id);
    },
    dispose() {
      disposed = true;
      for (const handle of timers.values()) clearTimeout(handle);
      timers.clear();
    },
  };
}

export function createWorkerClock(environment: WorkerClockEnvironment = {}): WorkerClock {
  const canUseWorker =
    environment.createWorker !== undefined ||
    (typeof Worker !== "undefined" &&
      typeof Blob !== "undefined" &&
      typeof URL !== "undefined" &&
      typeof URL.createObjectURL === "function");
  if (!canUseWorker) return createPageClock();

  const createWorker =
    environment.createWorker ?? ((url: string) => new Worker(url) as unknown as ClockWorker);
  const createObjectUrl =
    environment.createObjectUrl ?? ((blob: Blob) => URL.createObjectURL(blob));
  const revokeObjectUrl =
    environment.revokeObjectUrl ?? ((url: string) => URL.revokeObjectURL(url));
  const now = environment.now ?? (() => performance.now());

  let objectUrl: string | null = null;
  let worker: ClockWorker;
  try {
    objectUrl = createObjectUrl(new Blob([CLOCK_WORKER_SOURCE], { type: "text/javascript" }));
    worker = createWorker(objectUrl);
  } catch {
    // A blocked blob URL or a Worker that cannot start is not a failed
    // session: the page clock is late in a hidden tab, not broken.
    if (objectUrl !== null) revokeObjectUrl(objectUrl);
    return createPageClock();
  }

  interface PendingTimer {
    readonly callback: () => void;
    /** Page time, so a fallback can keep the remaining part of the delay. */
    readonly due: number;
  }

  const timers = new Map<number, PendingTimer>();
  /** Page timers, created on demand when the Worker fails after it starts. */
  let pageTimers: Map<number, ReturnType<typeof setTimeout>> | null = null;
  let nextId = 1;
  let disposed = false;

  worker.onmessage = (event) => {
    const message = event?.data as WorkerMessage | null | undefined;
    if (message?.type !== "fire" || typeof message.id !== "number") return;
    const timer = timers.get(message.id);
    if (!timer) return;
    timers.delete(message.id);
    timer.callback();
  };

  function scheduleOnPage(id: number, callback: () => void, delayMs: number): void {
    let handles = pageTimers;
    if (handles === null) {
      handles = new Map();
      pageTimers = handles;
    }
    const handle = setTimeout(
      () => {
        handles.delete(id);
        callback();
      },
      Math.max(0, delayMs),
    );
    handles.set(id, handle);
  }

  function fallBackToPageTimers(): void {
    if (disposed || pageTimers !== null) return;
    const pending = [...timers];
    timers.clear();
    worker.onmessage = null;
    worker.onerror = null;
    worker.terminate();
    if (objectUrl !== null) {
      revokeObjectUrl(objectUrl);
      objectUrl = null;
    }
    pageTimers = new Map();
    const current = now();
    for (const [id, timer] of pending) {
      scheduleOnPage(id, timer.callback, Math.max(0, timer.due - current));
    }
  }

  // A CSP-blocked blob Worker does not throw: it fires an async error event.
  // Without this handler every session delay would silently never fire.
  worker.onerror = () => fallBackToPageTimers();

  return {
    setTimeout(callback, delayMs) {
      const id = nextId++;
      if (disposed) return id;
      const delay = Math.max(0, delayMs);
      if (pageTimers !== null) {
        scheduleOnPage(id, callback, delay);
        return id;
      }
      timers.set(id, { callback, due: now() + delay });
      worker.postMessage({ type: "schedule", id, delayMs: delay });
      return id;
    },
    clearTimeout(id) {
      if (disposed) return;
      if (pageTimers !== null) {
        const handle = pageTimers.get(id);
        if (handle !== undefined) clearTimeout(handle);
        pageTimers.delete(id);
        return;
      }
      if (!timers.delete(id)) return;
      worker.postMessage({ type: "cancel", id });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (pageTimers !== null) {
        for (const handle of pageTimers.values()) clearTimeout(handle);
        pageTimers.clear();
        return;
      }
      timers.clear();
      worker.postMessage({ type: "stop" });
      worker.terminate();
      if (objectUrl !== null) revokeObjectUrl(objectUrl);
    },
  };
}
