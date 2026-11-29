import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CLOCK_WORKER_SOURCE,
  type ClockWorker,
  type ClockWorkerScope,
  clockWorkerMain,
  createWorkerClock,
} from "./worker-clock";

afterEach(() => {
  vi.useRealTimers();
});

interface FakeTimer {
  readonly handle: number;
  readonly callback: () => void;
  readonly due: number;
}

/** Runs the real Worker body against a controllable clock and timer set. */
function workerHarness() {
  const posted: unknown[] = [];
  const timers = new Map<number, FakeTimer>();
  let nextHandle = 1;
  let now = 0;
  let closed = false;
  const scope: ClockWorkerScope = {
    onmessage: null,
    postMessage(message) {
      posted.push(message);
    },
    close() {
      closed = true;
    },
  };
  clockWorkerMain(
    scope,
    () => now,
    (callback, delayMs) => {
      const handle = nextHandle++;
      timers.set(handle, { handle, callback, due: now + delayMs });
      return handle;
    },
    (handle) => {
      timers.delete(handle as number);
    },
  );

  function nextTimer(): FakeTimer | null {
    let earliest: FakeTimer | null = null;
    for (const timer of timers.values()) {
      if (earliest === null || timer.due < earliest.due) earliest = timer;
    }
    return earliest;
  }

  return {
    posted,
    scope,
    timers,
    get closed() {
      return closed;
    },
    send(message: unknown) {
      scope.onmessage?.({ data: message });
    },
    /** Fires the earliest pending timer, at its due time or later. */
    runNext() {
      const timer = nextTimer();
      if (!timer) throw new Error("no timer is pending");
      timers.delete(timer.handle);
      now = Math.max(now, timer.due);
      timer.callback();
    },
    /** Lets time pass normally: every timer due in the window fires in order. */
    advanceBy(ms: number) {
      const target = now + ms;
      for (;;) {
        const timer = nextTimer();
        if (!timer || timer.due > target) break;
        timers.delete(timer.handle);
        now = Math.max(now, timer.due);
        timer.callback();
      }
      now = target;
    },
    /** The tab froze: time passed without any timer callback running. */
    stallTo(at: number) {
      now = at;
    },
  };
}

describe("the session Worker clock", () => {
  it("fires timers in deadline order, not insertion order", () => {
    const harness = workerHarness();
    harness.send({ type: "schedule", id: 1, delayMs: 200 });
    harness.send({ type: "schedule", id: 2, delayMs: 100 });

    harness.advanceBy(250);

    expect(harness.posted).toEqual([
      { type: "fire", id: 2 },
      { type: "fire", id: 1 },
    ]);
  });

  it("fires every overdue timer in deadline order after a stall", () => {
    const harness = workerHarness();
    harness.send({ type: "schedule", id: 1, delayMs: 200 });
    harness.send({ type: "schedule", id: 2, delayMs: 100 });

    harness.stallTo(300);
    harness.runNext();

    expect(harness.posted).toEqual([
      { type: "fire", id: 2 },
      { type: "fire", id: 1 },
    ]);
    expect(harness.timers.size).toBe(0);
  });

  it("fires a late timer once and never re-arms it from the late time", () => {
    const harness = workerHarness();
    harness.send({ type: "schedule", id: 1, delayMs: 100 });

    harness.stallTo(450);
    harness.runNext();

    expect(harness.posted).toEqual([{ type: "fire", id: 1 }]);
    harness.advanceBy(10_000);
    expect(harness.posted).toEqual([{ type: "fire", id: 1 }]);
    expect(harness.timers.size).toBe(0);
  });

  it("cancels a pending timer and never fires it", () => {
    const harness = workerHarness();
    harness.send({ type: "schedule", id: 1, delayMs: 100 });
    harness.send({ type: "schedule", id: 2, delayMs: 200 });
    harness.send({ type: "cancel", id: 1 });
    harness.send({ type: "cancel", id: 99 });

    harness.advanceBy(250);

    expect(harness.posted).toEqual([{ type: "fire", id: 2 }]);
  });

  it("closes the Worker and drops pending timers on stop", () => {
    const harness = workerHarness();
    harness.send({ type: "schedule", id: 1, delayMs: 100 });

    harness.send({ type: "stop" });

    expect(harness.closed).toBe(true);
    expect(harness.scope.onmessage).toBeNull();
    expect(harness.timers.size).toBe(0);
    expect(harness.posted).toEqual([]);
  });

  it("builds a self-contained Worker source", () => {
    const posted: unknown[] = [];
    const scope: ClockWorkerScope = {
      onmessage: null,
      postMessage: (message) => posted.push(message),
      close() {},
    };
    const timers: number[] = [];
    new Function("self", "performance", "setTimeout", "clearTimeout", CLOCK_WORKER_SOURCE)(
      scope,
      { now: () => 0 },
      (callback: () => void) => {
        timers.push(1);
        return callback;
      },
      () => undefined,
    );
    scope.onmessage?.({ data: { type: "schedule", id: 7, delayMs: 10 } });
    expect(timers).toHaveLength(1);
    expect(posted).toEqual([]);
  });
});

describe("the XState clock", () => {
  function fakeWorker() {
    const posted: unknown[] = [];
    const worker: ClockWorker = {
      onmessage: null,
      postMessage: vi.fn((message: unknown) => {
        posted.push(message);
      }),
      terminate: vi.fn(),
    };
    return { worker, posted };
  }

  function createClock() {
    const created: Array<{ url: string; worker: ClockWorker }> = [];
    const revoke = vi.fn();
    const clock = createWorkerClock({
      createWorker: (url) => {
        const fake = fakeWorker();
        created.push({ url, worker: fake.worker });
        return fake.worker;
      },
      createObjectUrl: () => "blob:clock",
      revokeObjectUrl: revoke,
    });
    return { clock, created, revoke };
  }

  it("schedules one timer with the Worker and fires it on the message", () => {
    const { clock, created } = createClock();
    const callback = vi.fn();

    const id = clock.setTimeout(callback, 250);

    expect(created[0]?.url).toBe("blob:clock");
    expect(created[0]?.worker.postMessage).toHaveBeenCalledWith({
      type: "schedule",
      id,
      delayMs: 250,
    });
    created[0]?.worker.onmessage?.({ data: { type: "fire", id } });
    expect(callback).toHaveBeenCalledOnce();
    created[0]?.worker.onmessage?.({ data: { type: "fire", id } });
    expect(callback).toHaveBeenCalledOnce();
  });

  it("cancels through the Worker and ignores a fire that was already sent", () => {
    const { clock, created } = createClock();
    const callback = vi.fn();

    const id = clock.setTimeout(callback, 1000);
    clock.clearTimeout(id);

    expect(created[0]?.worker.postMessage).toHaveBeenLastCalledWith({ type: "cancel", id });
    created[0]?.worker.onmessage?.({ data: { type: "fire", id } });
    expect(callback).not.toHaveBeenCalled();
  });

  it("terminates the Worker, revokes its URL and drops pending callbacks", () => {
    const { clock, created, revoke } = createClock();
    const callback = vi.fn();
    const id = clock.setTimeout(callback, 1000);

    clock.dispose();

    expect(created[0]?.worker.postMessage).toHaveBeenLastCalledWith({ type: "stop" });
    expect(created[0]?.worker.terminate).toHaveBeenCalledOnce();
    expect(revoke).toHaveBeenCalledWith("blob:clock");
    created[0]?.worker.onmessage?.({ data: { type: "fire", id } });
    expect(callback).not.toHaveBeenCalled();
  });

  it("falls back to page timers when the Worker cannot start", () => {
    vi.useFakeTimers();
    const revoke = vi.fn();
    const clock = createWorkerClock({
      createWorker: () => {
        throw new Error("blocked by a content security policy");
      },
      createObjectUrl: () => "blob:blocked",
      revokeObjectUrl: revoke,
    });
    const callback = vi.fn();

    clock.setTimeout(callback, 1000);
    vi.advanceTimersByTime(999);
    expect(callback).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(callback).toHaveBeenCalledOnce();
    expect(revoke).toHaveBeenCalledWith("blob:blocked");
  });

  it("uses page timers where Workers are unavailable (jsdom)", () => {
    vi.useFakeTimers();
    const clock = createWorkerClock();
    const callback = vi.fn();

    clock.setTimeout(callback, 500);
    vi.advanceTimersByTime(500);
    expect(callback).toHaveBeenCalledOnce();

    const cancelled = vi.fn();
    const id = clock.setTimeout(cancelled, 500);
    clock.clearTimeout(id);
    vi.advanceTimersByTime(500);
    expect(cancelled).not.toHaveBeenCalled();

    const dropped = vi.fn();
    clock.setTimeout(dropped, 500);
    clock.dispose();
    vi.advanceTimersByTime(500);
    expect(dropped).not.toHaveBeenCalled();
  });
});
