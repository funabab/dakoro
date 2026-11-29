import { describe, expect, it, vi } from "vitest";
import { createFileProgressReporter, createProgressReporter } from "./progress";

describe("createProgressReporter", () => {
  it("keeps fractions in order, clamped, and stops short of 1 until finish", () => {
    const seen: number[] = [];
    const reporter = createProgressReporter((fraction) => seen.push(fraction));

    for (const fraction of [0, 0, 0.5, 0.4, 0.5, 1, Number.NaN, -1, 2]) reporter.report(fraction);
    expect(seen).toEqual([0, 0.5, 0.99]);

    reporter.finish();
    reporter.finish();
    expect(seen).toEqual([0, 0.5, 0.99, 1]);
  });
});

describe("createFileProgressReporter", () => {
  it("stays at 0 until the weights size is known, then follows all files", () => {
    const seen: number[] = [];
    const reporter = createFileProgressReporter((fraction) => seen.push(fraction));

    reporter.update({ file: "config", loaded: 50, total: 100 });
    expect(seen).toEqual([]);

    reporter.update({ file: "weights", loaded: 0, total: 1000 });
    expect(seen.at(-1)).toBeCloseTo(0.045);

    reporter.update({ file: "config", loaded: 100, total: 100 });
    expect(seen.at(-1)).toBeCloseTo(0.091);

    reporter.update({ file: "weights", loaded: 250, total: 1000 });
    expect(seen.at(-1)).toBeCloseTo(0.318);

    reporter.finish();
    expect(seen.at(-1)).toBe(1);
  });

  it("stays at 0 then jumps to 1 when the server sends no weights length", () => {
    const seen: number[] = [];
    const reporter = createFileProgressReporter((fraction) => seen.push(fraction));

    for (const loaded of [0, 10_000, 40_000]) {
      reporter.update({ file: "weights", loaded, total: null });
    }
    expect(seen).toEqual([]);

    reporter.finish();
    expect(seen).toEqual([1]);
  });

  it("never goes backwards when a new file starts", () => {
    const seen: number[] = [];
    const reporter = createFileProgressReporter((fraction) => seen.push(fraction));

    reporter.update({ file: "weights", loaded: 500, total: 1000 });
    reporter.update({ file: "voice:default", loaded: 0, total: 500 });
    reporter.update({ file: "weights", loaded: 600, total: 1000 });

    // 500/1500 and 600/1500 are below the 500/1000 already shown; the bar
    // holds until the remaining files catch up (or finish()).
    expect(seen).toEqual([0.5]);
  });

  it("reports 1 only at finish", () => {
    const onProgress = vi.fn();
    const reporter = createFileProgressReporter(onProgress);
    reporter.update({ file: "weights", loaded: 1000, total: 1000 });
    expect(onProgress).toHaveBeenLastCalledWith(0.99);
    reporter.finish();
    expect(onProgress).toHaveBeenLastCalledWith(1);
  });
});
