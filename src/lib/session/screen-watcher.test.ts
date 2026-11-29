import { describe, expect, it, vi } from "vitest";
import type { SessionScreenEvent } from "~/app/session/machine/types";
import { NanoUnavailableError } from "./nano";
import type { CapturedFrame, ScreenCapture, ShareStartResult } from "./screen";
import { createScreenWatcher } from "./screen-watcher";

const FRAME: CapturedFrame = {
  data: "abc",
  mimeType: "image/jpeg",
  width: 1024,
  height: 576,
  changed: true,
  at: 0,
};

function fakeCapture() {
  let onFrame: ((frame: CapturedFrame) => void) | null = null;
  const settle = vi.fn(async () => undefined);
  const pause = vi.fn();
  const resume = vi.fn();
  const capture: ScreenCapture = {
    requestShare: async (): Promise<ShareStartResult> => ({ kind: "started", surface: "monitor" }),
    start: (callback) => {
      onFrame = callback;
    },
    unwatch: () => {
      onFrame = null;
    },
    settle,
    pause,
    resume,
    stopShare: vi.fn(),
    dispose: vi.fn(),
    onShareStopped: () => () => undefined,
    sharing: true,
  };
  return {
    capture,
    settle,
    pause,
    resume,
    emit: (frame: CapturedFrame) => onFrame?.(frame),
  };
}

async function flush(times = 8): Promise<void> {
  for (let index = 0; index < times; index += 1) await Promise.resolve();
}

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("the screen watcher", () => {
  it("passes the current setup and changed flag to the machine", async () => {
    const fake = fakeCapture();
    const readFrame = vi.fn(async () => ({ verdict: "on-task" as const }));
    const watcher = createScreenWatcher({
      capture: fake.capture,
      readFrame,
      setup: () => ({ goal: "lesson 4", keyNames: ["lesson 4"] }),
    });
    const events: SessionScreenEvent[] = [];
    watcher.watch((event) => events.push(event));

    fake.emit(FRAME);
    await Promise.resolve();

    expect(readFrame).toHaveBeenCalledWith({
      goal: "lesson 4",
      keyNames: ["lesson 4"],
      image: { mimeType: "image/jpeg", data: "abc" },
    });
    expect(events).toEqual([{ type: "FRAME_READ", verdict: "on-task", changed: true }]);
  });

  it("keeps one Nano read at a time and coalesces the waiting frames", async () => {
    const fake = fakeCapture();
    const first = deferred<{ verdict: "on-task" }>();
    const calls: string[] = [];
    const readFrame = vi.fn(async () => {
      calls.push("read");
      return calls.length === 1 ? first.promise : { verdict: "on-task" as const };
    });
    const watcher = createScreenWatcher({
      capture: fake.capture,
      readFrame,
      setup: () => ({ goal: "g", keyNames: [] }),
    });
    watcher.watch(() => undefined);

    fake.emit(FRAME);
    fake.emit({ ...FRAME, changed: false });
    fake.emit({ ...FRAME, changed: true });
    await Promise.resolve();
    expect(calls).toHaveLength(1);

    first.resolve({ verdict: "on-task" });
    await flush();
    expect(calls).toHaveLength(2);
  });

  it("reports MODEL_LOST once and pauses the capture", async () => {
    const fake = fakeCapture();
    const readFrame = vi.fn(async () => {
      throw new NanoUnavailableError("downloadable");
    });
    const watcher = createScreenWatcher({
      capture: fake.capture,
      readFrame,
      setup: () => ({ goal: "g", keyNames: [] }),
    });
    const events: SessionScreenEvent[] = [];
    watcher.watch((event) => events.push(event));

    fake.emit(FRAME);
    fake.emit(FRAME);
    await Promise.resolve();
    await Promise.resolve();

    expect(fake.pause).toHaveBeenCalled();
    expect(events).toEqual([
      { type: "MODEL_LOST", reason: expect.stringContaining("Gemini Nano") },
    ]);
    expect(readFrame).toHaveBeenCalledTimes(1);
  });

  it("turns any other read failure into unsure, never a nudge", async () => {
    const fake = fakeCapture();
    const watcher = createScreenWatcher({
      capture: fake.capture,
      readFrame: async () => {
        throw new Error("temporary");
      },
      setup: () => ({ goal: "g", keyNames: [] }),
    });
    const events: SessionScreenEvent[] = [];
    watcher.watch((event) => events.push(event));

    fake.emit(FRAME);
    await Promise.resolve();

    expect(events).toEqual([{ type: "FRAME_READ", verdict: "unsure", changed: true }]);
  });

  it("settles the in-flight read before resolving and drops later frames", async () => {
    const fake = fakeCapture();
    const pending = deferred<{ verdict: "on-task" }>();
    const readFrame = vi.fn(() => pending.promise);
    const watcher = createScreenWatcher({
      capture: fake.capture,
      readFrame,
      setup: () => ({ goal: "g", keyNames: [] }),
    });
    const events: SessionScreenEvent[] = [];
    watcher.watch((event) => events.push(event));
    fake.emit(FRAME);
    await Promise.resolve();

    let settled = false;
    const settling = watcher.settle().then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);

    pending.resolve({ verdict: "on-task" });
    await settling;
    expect(events).toHaveLength(1);

    fake.emit(FRAME);
    await Promise.resolve();
    expect(events).toHaveLength(1);
  });

  it("stops delivering after unwatch", async () => {
    const fake = fakeCapture();
    const watcher = createScreenWatcher({
      capture: fake.capture,
      readFrame: async () => ({ verdict: "on-task" }),
      setup: () => ({ goal: "g", keyNames: [] }),
    });
    const events: SessionScreenEvent[] = [];
    watcher.watch((event) => events.push(event));
    watcher.unwatch();
    fake.emit(FRAME);
    await Promise.resolve();
    expect(events).toEqual([]);
  });
});
