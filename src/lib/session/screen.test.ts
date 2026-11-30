import { afterEach, describe, expect, it, vi } from "vitest";
import {
  changedPercent,
  downscaleSize,
  isChangeSignificant,
  isReadDue,
  type SmallFrame,
} from "./frames";
import {
  type CanvasLike,
  type CapturedImage,
  type CaptureTicker,
  createScreenCapture,
  createVideoFrameSource,
  createWorkerTicker,
  type FrameSource,
  type MediaStreamLike,
  type ShareTrackLike,
  type TickerWorker,
  WHOLE_SCREEN_CONSTRAINTS,
} from "./screen";

afterEach(() => {
  vi.useRealTimers();
});

const CONFIG = {
  changeCheckIntervalMs: 1000,
  stillFrameIntervalSeconds: 30,
  changeThresholdPercent: 2,
};

const JPEG: CapturedImage = {
  data: "aGVsbG8=",
  mimeType: "image/jpeg",
  width: 1024,
  height: 576,
};

function smallFrame(value: number): SmallFrame {
  return {
    width: 2,
    height: 1,
    data: new Uint8ClampedArray([value, value, value, 255, 0, 0, 0, 255]),
  };
}

interface FakeTrack extends ShareTrackLike {
  readonly stopCalls: () => number;
  end(): void;
}

function fakeTrack(displaySurface: string | undefined): FakeTrack {
  let readyState = "live";
  let ended: (() => void) | null = null;
  let stops = 0;
  const track: FakeTrack = {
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
      stops += 1;
      readyState = "ended";
    },
    stopCalls: () => stops,
    end: () => {
      readyState = "ended";
      ended?.();
    },
  };
  return track;
}

function fakeStream(track: FakeTrack): MediaStreamLike & { tracks: FakeTrack[] } {
  const tracks = [track];
  return { tracks, getVideoTracks: () => tracks, getTracks: () => tracks };
}

function fakeSource(): FrameSource & {
  small: SmallFrame | null;
  grabJpeg: ReturnType<typeof vi.fn>;
  dispose: ReturnType<typeof vi.fn>;
} {
  const source = {
    small: smallFrame(0),
    grabSmall: async () => source.small,
    grabJpeg: vi.fn(async () => JPEG),
    dispose: vi.fn(),
  };
  return source;
}

function fakeTicker() {
  let tick: (() => void) | null = null;
  const intervals: number[] = [];
  let stops = 0;
  const ticker: CaptureTicker = {
    start(intervalMs, next) {
      intervals.push(intervalMs);
      tick = next;
    },
    stop() {
      stops += 1;
      tick = null;
    },
  };
  return {
    ticker,
    intervals,
    stops: () => stops,
    tick: () => tick?.(),
  };
}

async function flush(times = 8): Promise<void> {
  for (let index = 0; index < times; index += 1) await Promise.resolve();
}

function fakeCanvasEnvironment() {
  const drawImage = vi.fn();
  const getImageData = vi.fn((_sx: number, _sy: number, width: number, height: number) => ({
    data: new Uint8ClampedArray(width * height * 4),
  }));
  const convertToBlob = vi.fn(
    async () => new Blob([new Uint8Array([1, 2, 3])], { type: "image/jpeg" }),
  );
  const canvases: CanvasLike[] = [];
  const contextOptions: Array<{ willReadFrequently?: boolean } | undefined> = [];
  const createCanvas = vi.fn((width: number, height: number) => {
    const canvas: CanvasLike = {
      width,
      height,
      getContext: (_contextId, options) => {
        contextOptions.push(options);
        return { drawImage, getImageData } as never;
      },
      convertToBlob,
    };
    canvases.push(canvas);
    return canvas;
  });
  return { createCanvas, canvases, contextOptions, drawImage, getImageData, convertToBlob };
}

function fakeVideo() {
  return {
    srcObject: null as unknown,
    muted: false,
    playsInline: false,
    videoWidth: 1920,
    videoHeight: 1080,
    play: vi.fn(async () => undefined),
    pause: vi.fn(),
    remove: vi.fn(),
  };
}

describe("frame maths", () => {
  it("downscales the long side without ever scaling up", () => {
    expect(downscaleSize(1920, 1080, 1024)).toEqual({ width: 1024, height: 576 });
    expect(downscaleSize(1080, 1920, 1024)).toEqual({ width: 576, height: 1024 });
    expect(downscaleSize(800, 600, 1024)).toEqual({ width: 800, height: 600 });
    expect(downscaleSize(0, 0, 1024)).toEqual({ width: 0, height: 0 });
  });

  it("counts changed pixels and ignores noise below the channel tolerance", () => {
    const black = new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 255]);
    const noisy = new Uint8ClampedArray([5, 5, 5, 255, 0, 0, 0, 255]);
    const oneChanged = new Uint8ClampedArray([0, 0, 0, 255, 200, 200, 200, 255]);
    expect(changedPercent(black, black)).toBe(0);
    expect(changedPercent(black, noisy)).toBe(0);
    expect(changedPercent(black, oneChanged)).toBe(50);
    expect(changedPercent(black, new Uint8ClampedArray([0, 0, 0, 255]))).toBe(100);
  });

  it("treats a change at the threshold as significant", () => {
    expect(isChangeSignificant(2, 2)).toBe(true);
    expect(isChangeSignificant(1.9, 2)).toBe(false);
  });

  it("reads immediately, on a change, or at the still interval", () => {
    expect(
      isReadDue({ now: 0, lastReadAt: null, stillFrameIntervalMs: 30_000, changed: false }),
    ).toBe(true);
    expect(
      isReadDue({ now: 1000, lastReadAt: 1000, stillFrameIntervalMs: 30_000, changed: false }),
    ).toBe(false);
    expect(
      isReadDue({ now: 1000, lastReadAt: 1000, stillFrameIntervalMs: 30_000, changed: true }),
    ).toBe(true);
    expect(
      isReadDue({ now: 31_000, lastReadAt: 1000, stillFrameIntervalMs: 30_000, changed: false }),
    ).toBe(true);
  });
});

describe("screen capture", () => {
  it("asks for a whole screen with every restrictive hint", async () => {
    const getDisplayMedia = vi.fn(async () => fakeStream(fakeTrack("monitor")));
    const capture = createScreenCapture({ config: CONFIG, getDisplayMedia });

    await expect(capture.requestShare()).resolves.toEqual({ kind: "started", surface: "monitor" });
    expect(getDisplayMedia).toHaveBeenCalledWith(WHOLE_SCREEN_CONSTRAINTS);
    expect(capture.sharing).toBe(true);
  });

  it("stops a window or tab share and reports it", async () => {
    const track = fakeTrack("window");
    const capture = createScreenCapture({
      config: CONFIG,
      getDisplayMedia: async () => fakeStream(track),
    });

    await expect(capture.requestShare()).resolves.toEqual({
      kind: "wrong-surface",
      surface: "window",
    });
    expect(track.stopCalls()).toBe(1);
    expect(capture.sharing).toBe(false);
  });

  it("maps Chrome's browser surface to a tab", async () => {
    const track = fakeTrack("browser");
    const capture = createScreenCapture({
      config: CONFIG,
      getDisplayMedia: async () => fakeStream(track),
    });

    await expect(capture.requestShare()).resolves.toEqual({
      kind: "wrong-surface",
      surface: "tab",
    });
    expect(track.stopCalls()).toBe(1);
    expect(capture.sharing).toBe(false);
  });

  it("maps a missing surface to a window", async () => {
    const track = fakeTrack(undefined);
    const capture = createScreenCapture({
      config: CONFIG,
      getDisplayMedia: async () => fakeStream(track),
    });

    await expect(capture.requestShare()).resolves.toEqual({
      kind: "wrong-surface",
      surface: "window",
    });
  });

  it("reports a cancelled picker without leaving a stream", async () => {
    const capture = createScreenCapture({
      config: CONFIG,
      getDisplayMedia: async () => {
        throw new DOMException("The user cancelled", "NotAllowedError");
      },
    });

    await expect(capture.requestShare()).resolves.toEqual({ kind: "cancelled" });
    expect(capture.sharing).toBe(false);
  });

  it("treats a stream without a video track as cancelled", async () => {
    const track = fakeTrack("monitor");
    const stream: MediaStreamLike = {
      getVideoTracks: () => [],
      getTracks: () => [track],
    };
    const capture = createScreenCapture({ config: CONFIG, getDisplayMedia: async () => stream });

    await expect(capture.requestShare()).resolves.toEqual({ kind: "cancelled" });
    expect(track.stopCalls()).toBe(1);
  });

  it("detects Chrome's Stop sharing and releases everything", async () => {
    const track = fakeTrack("monitor");
    const capture = createScreenCapture({
      config: CONFIG,
      getDisplayMedia: async () => fakeStream(track),
    });
    const stopped = vi.fn();
    capture.onShareStopped(stopped);

    await capture.requestShare();
    track.end();

    expect(capture.sharing).toBe(false);
    expect(track.stopCalls()).toBeGreaterThan(0);
    expect(stopped).toHaveBeenCalledOnce();
  });

  it("reads the first frame, then only a change or the still interval", async () => {
    vi.useFakeTimers();
    const source = fakeSource();
    const capture = createScreenCapture({
      config: CONFIG,
      now: () => Date.now(),
      getDisplayMedia: async () => fakeStream(fakeTrack("monitor")),
      createFrameSource: () => source,
    });
    await capture.requestShare();
    const frames: unknown[] = [];
    capture.start((frame) => frames.push(frame));

    await vi.advanceTimersByTimeAsync(0);
    expect(frames).toHaveLength(1);
    expect(frames[0]).toMatchObject({ changed: true });

    source.small = smallFrame(0);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(frames).toHaveLength(1);

    source.small = smallFrame(255);
    await vi.advanceTimersByTimeAsync(1000);
    expect(frames).toHaveLength(2);
    expect(frames[1]).toMatchObject({ changed: true });

    source.small = smallFrame(255);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(frames.length).toBeGreaterThanOrEqual(3);
    expect(frames.at(-1)).toMatchObject({ changed: false });
  });

  it("pauses and resumes with a fresh baseline", async () => {
    vi.useFakeTimers();
    const source = fakeSource();
    const capture = createScreenCapture({
      config: CONFIG,
      now: () => Date.now(),
      getDisplayMedia: async () => fakeStream(fakeTrack("monitor")),
      createFrameSource: () => source,
    });
    await capture.requestShare();
    const frames: unknown[] = [];
    capture.start((frame) => frames.push(frame));
    await vi.advanceTimersByTimeAsync(0);
    expect(frames).toHaveLength(1);

    capture.pause();
    source.small = smallFrame(255);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(frames).toHaveLength(1);

    capture.resume();
    await vi.advanceTimersByTimeAsync(0);
    expect(frames).toHaveLength(2);
    expect(frames[1]).toMatchObject({ changed: true });
  });

  it("settles an in-flight grab and stops delivery afterwards", async () => {
    vi.useFakeTimers();
    const source = fakeSource();
    let resolveJpeg: (image: CapturedImage) => void = () => undefined;
    source.grabJpeg.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveJpeg = resolve;
        }),
    );
    const capture = createScreenCapture({
      config: CONFIG,
      now: () => Date.now(),
      getDisplayMedia: async () => fakeStream(fakeTrack("monitor")),
      createFrameSource: () => source,
    });
    await capture.requestShare();
    const frames: unknown[] = [];
    capture.start((frame) => frames.push(frame));
    await vi.advanceTimersByTimeAsync(0);

    const settled = capture.settle();
    let done = false;
    void settled.then(() => {
      done = true;
    });
    await Promise.resolve();
    expect(done).toBe(false);

    resolveJpeg(JPEG);
    await settled;
    expect(frames).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(frames).toHaveLength(1);
  });

  it("takes its capture ticks from the injected worker ticker", async () => {
    const source = fakeSource();
    const fake = fakeTicker();
    const capture = createScreenCapture({
      config: CONFIG,
      now: () => Date.now(),
      getDisplayMedia: async () => fakeStream(fakeTrack("monitor")),
      createFrameSource: () => source,
      createTicker: () => fake.ticker,
    });
    await capture.requestShare();
    const frames: unknown[] = [];
    capture.start((frame) => frames.push(frame));
    await flush();

    expect(fake.intervals).toEqual([CONFIG.changeCheckIntervalMs]);
    expect(frames).toHaveLength(1);

    source.small = smallFrame(255);
    fake.tick();
    await flush();
    expect(frames).toHaveLength(2);

    capture.pause();
    expect(fake.stops()).toBe(1);
    fake.tick();
    await flush();
    expect(frames).toHaveLength(2);

    capture.resume();
    expect(fake.intervals).toHaveLength(2);
  });

  it("posts ticks from a worker and releases it on stop", () => {
    const workers: { worker: TickerWorker; url: string }[] = [];
    const revoke = vi.fn();
    let ticks = 0;
    const ticker = createWorkerTicker({
      createWorker: (url) => {
        const worker: TickerWorker = {
          onmessage: null,
          onerror: null,
          postMessage: vi.fn(),
          terminate: vi.fn(),
        };
        workers.push({ worker, url });
        return worker;
      },
      createObjectUrl: () => "blob:ticker",
      revokeObjectUrl: revoke,
    });

    ticker.start(1000, () => {
      ticks += 1;
    });
    const created = workers[0];
    expect(created?.url).toBe("blob:ticker");
    expect(created?.worker.postMessage).toHaveBeenCalledWith({ intervalMs: 1000 });

    created?.worker.onmessage?.({});
    expect(ticks).toBe(1);

    ticker.stop();
    expect(created?.worker.terminate).toHaveBeenCalled();
    expect(revoke).toHaveBeenCalledWith("blob:ticker");
  });

  it("falls back to page ticks when the ticker Worker errors after it starts", () => {
    vi.useFakeTimers();
    const workers: TickerWorker[] = [];
    const revoke = vi.fn();
    let ticks = 0;
    const ticker = createWorkerTicker({
      createWorker: () => {
        const worker: TickerWorker = {
          onmessage: null,
          onerror: null,
          postMessage: vi.fn(),
          terminate: vi.fn(),
        };
        workers.push(worker);
        return worker;
      },
      createObjectUrl: () => "blob:ticker",
      revokeObjectUrl: revoke,
    });

    ticker.start(1000, () => {
      ticks += 1;
    });
    workers[0]?.onerror?.({});
    expect(workers[0]?.terminate).toHaveBeenCalledOnce();
    expect(revoke).toHaveBeenCalledWith("blob:ticker");

    vi.advanceTimersByTime(999);
    expect(ticks).toBe(0);
    vi.advanceTimersByTime(1);
    expect(ticks).toBe(1);
    vi.advanceTimersByTime(1000);
    expect(ticks).toBe(2);

    ticker.stop();
    vi.advanceTimersByTime(5000);
    expect(ticks).toBe(2);
  });

  it("stops the share on request and releases the stream", async () => {
    const track = fakeTrack("monitor");
    const source = fakeSource();
    const capture = createScreenCapture({
      config: CONFIG,
      getDisplayMedia: async () => fakeStream(track),
      createFrameSource: () => source,
    });
    await capture.requestShare();
    capture.start(() => undefined);
    capture.stopShare();

    expect(capture.sharing).toBe(false);
    expect(track.stopCalls()).toBeGreaterThan(0);
    expect(source.dispose).toHaveBeenCalledOnce();
  });
});

describe("the video frame source", () => {
  it("draws the change and read frames at their sizes and disposes the video", async () => {
    const environment = fakeCanvasEnvironment();
    const video = fakeVideo();
    const source = createVideoFrameSource(fakeStream(fakeTrack("monitor")), {
      createVideo: () => video,
      createCanvas: environment.createCanvas,
    });

    const small = await source.grabSmall();
    expect(small).toMatchObject({ width: 160, height: 90 });
    expect(environment.drawImage).toHaveBeenCalledWith(video, 0, 0, 160, 90);
    expect(environment.getImageData).toHaveBeenCalledWith(0, 0, 160, 90);

    const image = await source.grabJpeg();
    expect(image).toMatchObject({
      mimeType: "image/jpeg",
      width: 1024,
      height: 576,
      data: "AQID",
    });
    expect(environment.drawImage).toHaveBeenLastCalledWith(video, 0, 0, 1024, 576);
    expect(environment.convertToBlob).toHaveBeenCalledWith({
      type: "image/jpeg",
      quality: 0.7,
    });
    expect(video.play).toHaveBeenCalledOnce();
    expect(environment.createCanvas).toHaveBeenCalledTimes(2);

    await source.grabSmall();
    await source.grabJpeg();
    expect(environment.createCanvas).toHaveBeenCalledTimes(2);

    video.videoWidth = 800;
    video.videoHeight = 600;
    await source.grabSmall();
    await source.grabJpeg();
    expect(environment.createCanvas).toHaveBeenCalledTimes(2);
    expect(environment.canvases[0]).toMatchObject({ width: 160, height: 120 });
    expect(environment.canvases[1]).toMatchObject({ width: 800, height: 600 });

    source.dispose();
    expect(video.pause).toHaveBeenCalledOnce();
    expect(video.srcObject).toBeNull();
    expect(video.remove).toHaveBeenCalledOnce();
  });

  it("asks for willReadFrequently only on the change-check canvas", async () => {
    const environment = fakeCanvasEnvironment();
    const source = createVideoFrameSource(fakeStream(fakeTrack("monitor")), {
      createVideo: () => fakeVideo(),
      createCanvas: environment.createCanvas,
    });

    await source.grabSmall();
    await source.grabJpeg();

    expect(environment.contextOptions).toEqual([{ willReadFrequently: true }, undefined]);
  });

  it("returns no frame until the video has a size", async () => {
    const environment = fakeCanvasEnvironment();
    const video = fakeVideo();
    video.videoWidth = 0;
    video.videoHeight = 0;
    const source = createVideoFrameSource(fakeStream(fakeTrack("monitor")), {
      createVideo: () => video,
      createCanvas: environment.createCanvas,
    });

    await expect(source.grabSmall()).resolves.toBeNull();
    await expect(source.grabJpeg()).resolves.toBeNull();
    expect(environment.createCanvas).not.toHaveBeenCalled();
  });
});

describe("the frame source on a device without Gemini Nano", () => {
  it("hands back a 1536 px bitmap and never encodes the screen", async () => {
    const environment = fakeCanvasEnvironment();
    const video = fakeVideo();
    video.videoWidth = 3072;
    video.videoHeight = 1920;
    const bitmap = { width: 1536, height: 960, close: vi.fn() } as unknown as ImageBitmap;
    const createBitmap = vi.fn(async () => bitmap);
    const source = createVideoFrameSource(
      fakeStream(fakeTrack("monitor")),
      { createVideo: () => video, createCanvas: environment.createCanvas, createBitmap },
      "bitmap",
    );

    const image = await source.grabJpeg();

    expect(image).toEqual({ data: "", mimeType: "image/jpeg", width: 1536, height: 960, bitmap });
    expect(environment.drawImage).toHaveBeenLastCalledWith(video, 0, 0, 1536, 960);
    expect(createBitmap).toHaveBeenCalledOnce();
    expect(environment.convertToBlob).not.toHaveBeenCalled();
  });
});
