import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RoutineOccurrence } from "./occurrences";
import { MISSED_CHECK_INTERVAL_MS, type VisibilitySource, watchMissedOccurrences } from "./watch";

/** A document stand-in whose visibility can change from a test. */
function visibilityStub() {
  let state = "visible";
  const listeners = new Set<EventListener>();
  const source: VisibilitySource & {
    setState(next: string): void;
    listenerCount(): number;
  } = {
    get visibilityState() {
      return state;
    },
    addEventListener(_type, listener) {
      listeners.add(listener);
    },
    removeEventListener(_type, listener) {
      listeners.delete(listener);
    },
    setState(next) {
      state = next;
      for (const listener of listeners) listener(new Event("visibilitychange"));
    },
    listenerCount() {
      return listeners.size;
    },
  };
  return source;
}

function occurrence(start: number): RoutineOccurrence {
  return {
    id: `routine-1_${start}`,
    routineId: "routine-1",
    name: "Morning reading",
    goal: "Read one chapter",
    where: "on-screen",
    mode: "focused",
    minutes: 25,
    keyNames: [],
    start,
    end: start + 25 * 60_000,
    joinUntil: start + 10 * 60_000,
    state: "closed",
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("catching up while a tab stays open (PRD 9.11)", () => {
  it("checks on a quiet interval and reports what was missed", async () => {
    const missed = [occurrence(1_000)];
    const catchUp = vi.fn().mockResolvedValue(missed);
    const onMissed = vi.fn();

    const stop = watchMissedOccurrences({ catchUp, onMissed, visibility: null });
    expect(catchUp).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(MISSED_CHECK_INTERVAL_MS);
    expect(catchUp).toHaveBeenCalledTimes(1);
    expect(onMissed).toHaveBeenCalledWith(missed);

    await vi.advanceTimersByTimeAsync(MISSED_CHECK_INTERVAL_MS);
    expect(catchUp).toHaveBeenCalledTimes(2);
    stop();
  });

  it("checks when the tab becomes visible again, not when it hides", async () => {
    const visibility = visibilityStub();
    const catchUp = vi.fn().mockResolvedValue([]);

    const stop = watchMissedOccurrences({ catchUp, onMissed: vi.fn(), visibility });

    visibility.setState("hidden");
    expect(catchUp).not.toHaveBeenCalled();

    visibility.setState("visible");
    await vi.advanceTimersByTimeAsync(0);
    expect(catchUp).toHaveBeenCalledTimes(1);
    stop();
  });

  it("does not check while the tab is hidden, and checks when it returns", async () => {
    const visibility = visibilityStub();
    visibility.setState("hidden");
    const catchUp = vi.fn().mockResolvedValue([]);

    const stop = watchMissedOccurrences({ catchUp, onMissed: vi.fn(), visibility });
    await vi.advanceTimersByTimeAsync(MISSED_CHECK_INTERVAL_MS * 2);
    expect(catchUp).not.toHaveBeenCalled();

    visibility.setState("visible");
    await vi.advanceTimersByTimeAsync(0);
    expect(catchUp).toHaveBeenCalledTimes(1);
    stop();
  });

  it("does not stack checks that overlap", async () => {
    let finish: (() => void) | undefined;
    const catchUp = vi.fn(
      () =>
        new Promise<RoutineOccurrence[]>((resolve) => {
          finish = () => resolve([]);
        }),
    );

    const stop = watchMissedOccurrences({ catchUp, onMissed: vi.fn(), visibility: null });
    await vi.advanceTimersByTimeAsync(MISSED_CHECK_INTERVAL_MS);
    await vi.advanceTimersByTimeAsync(MISSED_CHECK_INTERVAL_MS);
    expect(catchUp).toHaveBeenCalledTimes(1);

    finish?.();
    await vi.advanceTimersByTimeAsync(MISSED_CHECK_INTERVAL_MS);
    expect(catchUp).toHaveBeenCalledTimes(2);
    finish?.();
    stop();
  });

  it("does not report an empty batch, survive a failure and stop cleanly", async () => {
    const visibility = visibilityStub();
    const catchUp = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce([]);
    const onMissed = vi.fn();

    const stop = watchMissedOccurrences({ catchUp, onMissed, visibility });
    await vi.advanceTimersByTimeAsync(MISSED_CHECK_INTERVAL_MS);
    expect(onMissed).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(MISSED_CHECK_INTERVAL_MS);
    expect(catchUp).toHaveBeenCalledTimes(2);
    expect(onMissed).not.toHaveBeenCalled();

    expect(visibility.listenerCount()).toBe(1);
    stop();
    expect(visibility.listenerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(MISSED_CHECK_INTERVAL_MS * 2);
    expect(catchUp).toHaveBeenCalledTimes(2);
  });
});
