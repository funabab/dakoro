import { describe, expect, it } from "vitest";
import {
  createFakeNano,
  createFakeScreenCapture,
  type FakeNanoOptions,
  type FakeScreenCaptureOptions,
} from "#test/session-fakes";
import type { NanoAvailability } from "~/lib/device/prompt-api";
import type { NanoClient, NanoGenerateRequest } from "./nano";
import { createNanoClient } from "./nano";
import {
  type CaptureTicker,
  createScreenCapture,
  type FrameSource,
  type MediaStreamLike,
  type ScreenCapture,
  type ShareStartResult,
  type ShareTrackLike,
} from "./screen";

/**
 * The real session adapters and the fakes must follow the same rules. Screens
 * and Playwright run against the fakes, so a path the fake allows but the real
 * adapter rejects (or the other way round) would only fail on a real device.
 * Every scenario runs the same script against the real adapter, with a stubbed
 * browser API, and against the fake, then asserts the same results.
 */

interface CallResult {
  readonly value?: unknown;
  readonly error?: { readonly name: string; readonly message: string };
}

async function outcome(call: () => Promise<unknown>): Promise<CallResult> {
  try {
    return { value: await call() };
  } catch (error) {
    if (typeof error === "object" && error !== null && "message" in error) {
      return {
        error: {
          name: "name" in error && typeof error.name === "string" ? error.name : "Error",
          message: String(error.message),
        },
      };
    }
    return { error: { name: "unknown", message: String(error) } };
  }
}

interface ParityScenario<TAdapter, TEnvironment, TOptions> {
  readonly name: string;
  readonly environment: TEnvironment;
  readonly fake: TOptions;
  readonly run: (adapter: TAdapter) => Promise<unknown>;
}

async function expectParity<TAdapter, TEnvironment, TOptions>(
  scenario: ParityScenario<TAdapter, TEnvironment, TOptions>,
  createReal: (environment: TEnvironment) => TAdapter,
  createFake: (options: TOptions) => TAdapter,
): Promise<void> {
  const real = await scenario.run(createReal(scenario.environment));
  const fake = await scenario.run(createFake(scenario.fake));
  expect(fake).toEqual(real);
}

interface ShareEnvironment {
  readonly displaySurface?: string;
  readonly cancel?: boolean;
  readonly noTrack?: boolean;
}

function fakeTrack(displaySurface: string | undefined): ShareTrackLike {
  let readyState = "live";
  return {
    get readyState() {
      return readyState;
    },
    getSettings: () => ({ displaySurface }),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    stop: () => {
      readyState = "ended";
    },
  };
}

function endableTrack(displaySurface: string | undefined) {
  let readyState = "live";
  let ended: (() => void) | null = null;
  const track: ShareTrackLike = {
    get readyState() {
      return readyState;
    },
    getSettings: () => ({ displaySurface }),
    addEventListener: (type, listener) => {
      if (type === "ended") ended = listener;
    },
    removeEventListener: () => {
      ended = null;
    },
    stop: () => {
      readyState = "ended";
    },
  };
  return {
    track,
    end: () => {
      readyState = "ended";
      ended?.();
    },
  };
}

function fakeStream(surface: string | undefined): MediaStreamLike {
  const track = fakeTrack(surface);
  return {
    getVideoTracks: () => [track],
    getTracks: () => [track],
  };
}

const CONFIG = {
  changeCheckIntervalMs: 1000,
  stillFrameIntervalSeconds: 30,
  changeThresholdPercent: 2,
};

const FRAME = {
  data: "abc",
  mimeType: "image/jpeg" as const,
  width: 1024,
  height: 576,
  changed: true,
  at: 0,
};

function createScreen(environment: ShareEnvironment): ScreenCapture {
  return createScreenCapture({
    config: CONFIG,
    getDisplayMedia: async () => {
      if (environment.cancel) throw new DOMException("cancelled", "NotAllowedError");
      if (environment.noTrack) {
        return { getVideoTracks: () => [], getTracks: () => [fakeTrack("monitor")] };
      }
      return fakeStream(environment.displaySurface);
    },
  });
}

async function shareResult(share: ShareStartResult): Promise<unknown> {
  return share;
}

const shareScenarios: readonly ParityScenario<
  ScreenCapture,
  ShareEnvironment,
  FakeScreenCaptureOptions
>[] = [
  {
    name: "starts on a whole screen",
    environment: { displaySurface: "monitor" },
    fake: {},
    run: async (capture) => ({
      result: await shareResult(await capture.requestShare()),
      sharing: capture.sharing,
    }),
  },
  {
    name: "reports a window",
    environment: { displaySurface: "window" },
    fake: { share: { kind: "wrong-surface", surface: "window" } },
    run: async (capture) => ({
      result: await shareResult(await capture.requestShare()),
      sharing: capture.sharing,
    }),
  },
  {
    name: "reports a tab as a tab",
    environment: { displaySurface: "browser" },
    fake: { share: { kind: "wrong-surface", surface: "tab" } },
    run: async (capture) => ({
      result: await shareResult(await capture.requestShare()),
      sharing: capture.sharing,
    }),
  },
  {
    name: "reports a cancelled picker",
    environment: { cancel: true },
    fake: { share: { kind: "cancelled" } },
    run: async (capture) => ({
      result: await shareResult(await capture.requestShare()),
      sharing: capture.sharing,
    }),
  },
  {
    name: "treats a stream with no video track as cancelled",
    environment: { noTrack: true },
    fake: { share: { kind: "cancelled" } },
    run: async (capture) => ({
      result: await shareResult(await capture.requestShare()),
      sharing: capture.sharing,
    }),
  },
];

describe("session adapter parity: sharing", () => {
  for (const scenario of shareScenarios) {
    it(scenario.name, async () => {
      await expectParity(scenario, createScreen, createFakeScreenCapture);
    });
  }

  it("fires the stopped listener once, only while sharing", async () => {
    const endable = endableTrack("monitor");
    const real = createScreenCapture({
      config: CONFIG,
      getDisplayMedia: async () => ({
        getVideoTracks: () => [endable.track],
        getTracks: () => [endable.track],
      }),
    });
    const fake = createFakeScreenCapture();
    const stopped: string[] = [];
    real.onShareStopped(() => stopped.push("stopped"));
    fake.onShareStopped(() => stopped.push("stopped"));
    await real.requestShare();
    await fake.requestShare();
    endable.end();
    fake.emitShareStopped();
    fake.emitShareStopped();
    expect(stopped).toEqual(["stopped", "stopped"]);
    expect(real.sharing).toBe(false);
    expect(fake.sharing).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* Pause and resume                                                           */
/* -------------------------------------------------------------------------- */

function manualTicker() {
  let tick: (() => void) | null = null;
  const ticker: CaptureTicker = {
    start: (_intervalMs, next) => {
      tick = next;
    },
    stop: () => {
      tick = null;
    },
  };
  return { ticker, tick: () => tick?.() };
}

function stillSource(): FrameSource {
  return {
    grabSmall: async () => ({
      width: 2,
      height: 1,
      data: new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 255]),
    }),
    grabJpeg: async () => ({
      data: "abc",
      mimeType: "image/jpeg",
      width: 1024,
      height: 576,
    }),
    dispose: () => undefined,
  };
}

async function flush(times = 8): Promise<void> {
  for (let index = 0; index < times; index += 1) await Promise.resolve();
}

async function runPauseScript(
  capture: ScreenCapture,
  tick: () => void,
): Promise<{ first: number; paused: number; resumed: number }> {
  const frames: unknown[] = [];
  await capture.requestShare();
  capture.start((frame) => frames.push(frame));
  tick();
  await flush();
  const first = frames.length;
  capture.pause();
  tick();
  await flush();
  const paused = frames.length - first;
  capture.resume();
  tick();
  await flush();
  return { first, paused, resumed: frames.length - first - paused };
}

describe("session adapter parity: pause and resume", () => {
  it("keeps the frame callback across a pause", async () => {
    const ticker = manualTicker();
    const real = createScreenCapture({
      config: CONFIG,
      getDisplayMedia: async () => fakeStream("monitor"),
      createFrameSource: stillSource,
      createTicker: () => ticker.ticker,
    });
    const fake = createFakeScreenCapture();
    const realResult = await runPauseScript(real, ticker.tick);
    const fakeResult = await runPauseScript(fake, () => fake.emitFrame(FRAME));
    expect(realResult).toEqual({ first: 1, paused: 0, resumed: 1 });
    expect(fakeResult).toEqual(realResult);
  });
});

/* -------------------------------------------------------------------------- */
/* Nano                                                                       */
/* -------------------------------------------------------------------------- */

interface NanoEnvironment {
  readonly availability?: NanoAvailability;
  readonly reloadFails?: boolean;
}

function realNano(environment: NanoEnvironment): NanoClient {
  return createNanoClient({
    backend: {
      availability: async () => environment.availability ?? "available",
      initialize: async () => {
        if (environment.reloadFails) throw new Error("reload failed");
      },
      model: () => ({
        generate: async (_request: NanoGenerateRequest) => '{"verdict":"on-task"}',
      }),
    },
  });
}

const nanoScenarios: readonly ParityScenario<NanoClient, NanoEnvironment, FakeNanoOptions>[] = [
  {
    name: "is available and reloads",
    environment: {},
    fake: {},
    run: async (nano) => ({
      availability: await nano.availability(),
      reload: await nano.reload(),
      generate: await outcome(() => nano.generate({ schema: "frame", prompt: "read" })),
    }),
  },
  {
    name: "reports a failed reload",
    environment: { reloadFails: true },
    fake: { reload: false },
    run: async (nano) => ({
      availability: await nano.availability(),
      reload: await nano.reload(),
      generate: await outcome(() => nano.generate({ schema: "frame", prompt: "read" })),
    }),
  },
  {
    name: "refuses a model that is only downloadable",
    environment: { availability: "downloadable" },
    fake: { availability: "downloadable", reload: false },
    run: async (nano) => ({
      availability: await nano.availability(),
      reload: await nano.reload(),
      generate: await outcome(() => nano.generate({ schema: "frame", prompt: "read" })),
    }),
  },
];

describe("session adapter parity: Nano", () => {
  for (const scenario of nanoScenarios) {
    it(scenario.name, async () => {
      await expectParity(scenario, realNano, createFakeNano);
    });
  }
});
