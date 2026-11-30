import { describe, expect, it, vi } from "vitest";
import type { AwardEvaluation } from "~/lib/progress";
import { type AppOpenSteps, ensureAppOpen, runAppOpen } from "./app-open";

const EVALUATION: AwardEvaluation = { trigger: { kind: "app-open" }, celebrated: [], changed: [] };

function steps(overrides: Partial<AppOpenSteps> = {}) {
  const order: string[] = [];
  const built: AppOpenSteps = {
    syncClock: vi.fn(async () => {
      order.push("sync");
    }),
    clockSynced: () => true,
    catchUpMissed: vi.fn(async () => {
      order.push("missed");
      return [];
    }),
    evaluateAwards: vi.fn(async () => {
      order.push("awards");
      return EVALUATION;
    }),
    ...overrides,
  };
  return { steps: built, order };
}

describe("what happens when the app opens (PRD 9.3, 9.11)", () => {
  it("syncs the clock, records the missed occurrences, then checks awards", async () => {
    const { steps: all, order } = steps();
    await expect(runAppOpen(all)).resolves.toBe("done");
    // Awards that depend on routines must see the misses first.
    expect(order).toEqual(["sync", "missed", "awards"]);
    expect(all.evaluateAwards).toHaveBeenCalledWith({ kind: "app-open" });
  });

  it("records nothing without a trusted time (PRD 9.18)", async () => {
    const { steps: all, order } = steps({ clockSynced: () => false });
    await expect(runAppOpen(all)).resolves.toBe("no-trusted-time");
    expect(order).toEqual(["sync"]);
    expect(all.catchUpMissed).not.toHaveBeenCalled();
    expect(all.evaluateAwards).not.toHaveBeenCalled();
  });

  it("still checks awards when the catch-up fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { steps: all } = steps({
      catchUpMissed: vi.fn(async () => {
        throw new Error("unavailable");
      }),
    });
    await expect(runAppOpen(all)).resolves.toBe("done");
    expect(all.evaluateAwards).toHaveBeenCalledTimes(1);
  });

  it("never rejects when the award check fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { steps: all } = steps({
      evaluateAwards: vi.fn(async () => {
        throw new Error("unavailable");
      }),
    });
    await expect(runAppOpen(all)).resolves.toBe("done");
  });
});

describe("once per open, and again on reconnect", () => {
  it("runs once per account, however many screens ask", async () => {
    const { steps: all } = steps();
    const first = ensureAppOpen("once-1", "UTC", { steps: all });
    const second = ensureAppOpen("once-1", "UTC", { steps: all });
    expect(second).toBe(first);
    await first;
    await ensureAppOpen("once-1", "UTC", { steps: all });
    expect(all.catchUpMissed).toHaveBeenCalledTimes(1);
    expect(all.evaluateAwards).toHaveBeenCalledTimes(1);
  });

  it("runs again when the connection returns", async () => {
    const { steps: all } = steps();
    await ensureAppOpen("again-1", "UTC", { steps: all });
    await ensureAppOpen("again-1", "UTC", { steps: all, again: true });
    expect(all.catchUpMissed).toHaveBeenCalledTimes(2);
    expect(all.evaluateAwards).toHaveBeenCalledTimes(2);
  });

  it("does not start a second run while one is still going", async () => {
    let finish!: () => void;
    const { steps: all } = steps({
      syncClock: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            finish = resolve;
          }),
      ),
    });
    const running = ensureAppOpen("busy-1", "UTC", { steps: all });
    const again = ensureAppOpen("busy-1", "UTC", { steps: all, again: true });
    expect(again).toBe(running);
    finish();
    await running;
    expect(all.syncClock).toHaveBeenCalledTimes(1);
  });

  it("tries again by itself after a run that had no trusted time", async () => {
    let synced = false;
    const { steps: all } = steps({ clockSynced: () => synced });
    await expect(ensureAppOpen("offline-1", "UTC", { steps: all })).resolves.toBe(
      "no-trusted-time",
    );
    synced = true;
    await expect(ensureAppOpen("offline-1", "UTC", { steps: all })).resolves.toBe("done");
    expect(all.evaluateAwards).toHaveBeenCalledTimes(1);
  });

  it("starts over for another account", async () => {
    const { steps: all } = steps();
    await ensureAppOpen("switch-1", "UTC", { steps: all });
    await ensureAppOpen("switch-2", "UTC", { steps: all });
    expect(all.evaluateAwards).toHaveBeenCalledTimes(2);
  });
});
