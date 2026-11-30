import type { SessionConfig, ShareSurface } from "~/features/session/machine/types";
import {
  CHANGE_FRAME_MAX_SIDE,
  changedPercent,
  downscaleSize,
  isChangeSignificant,
  isReadDue,
  READ_FRAME_JPEG_QUALITY,
  READ_FRAME_MAX_SIDE,
  type SmallFrame,
  TEXT_FRAME_MAX_SIDE,
} from "./frames";

/**
 * Screen capture for on-screen sessions (PRD 9.6, TECH-STACK 7).
 *
 * The browser only treats `displaySurface: "monitor"` as a hint, so the share
 * is verified after the user picks a surface and anything else is stopped.
 * Frames are compared at a low rate; only a changed screen, or a still screen
 * every frame interval, is downscaled and read.
 */

type CaptureConfig = Pick<
  SessionConfig,
  "changeCheckIntervalMs" | "stillFrameIntervalSeconds" | "changeThresholdPercent"
>;

/**
 * The complete constraint set. Chrome ignores the extra members as hints but
 * they keep the picker to whole screens and remove the in-share switcher, so
 * the user cannot silently downgrade to a window mid-session.
 * The DOM type omits these members; the browser still accepts them.
 */
export const WHOLE_SCREEN_CONSTRAINTS = {
  video: { displaySurface: "monitor" },
  audio: false,
  monitorTypeSurfaces: "include",
  surfaceSwitching: "exclude",
  selfBrowserSurface: "exclude",
  preferCurrentTab: false,
  systemAudio: "exclude",
} as const;

export interface ShareTrackLike {
  readonly readyState: string;
  getSettings(): { readonly displaySurface?: string };
  addEventListener(type: "ended", listener: () => void): void;
  removeEventListener(type: "ended", listener: () => void): void;
  stop(): void;
}

export interface MediaStreamLike {
  getVideoTracks(): readonly ShareTrackLike[];
  getTracks(): readonly { stop(): void }[];
}

export type GetDisplayMedia = (
  constraints: typeof WHOLE_SCREEN_CONSTRAINTS,
) => Promise<MediaStreamLike>;

export interface CapturedImage {
  /**
   * JPEG bytes, base64, without a data: prefix. Empty when the frame was
   * captured as a bitmap: that route never encodes the screen at all.
   */
  readonly data: string;
  readonly mimeType: "image/jpeg";
  readonly width: number;
  readonly height: number;
  /** The frame as a bitmap, for the on-device text reader (`read: "bitmap"`). */
  readonly bitmap?: ImageBitmap;
}

/**
 * What a read frame is. `"jpeg"` is the 1024 px image Gemini Nano reads.
 * `"bitmap"` is for a device without Nano: a 1536 px bitmap whose text is
 * read on the device, with no JPEG made (TECH-STACK 7.4).
 */
export type ReadFrameKind = "jpeg" | "bitmap";

export interface CapturedFrame extends CapturedImage {
  /** Whether the screen changed since the last frame reached Nano. */
  readonly changed: boolean;
  readonly at: number;
}

export type ShareStartResult =
  | { readonly kind: "started"; readonly surface: Extract<ShareSurface, "monitor"> }
  | { readonly kind: "cancelled" }
  | { readonly kind: "wrong-surface"; readonly surface: Extract<ShareSurface, "window" | "tab"> };

/** Chrome reports a tab as `"browser"`; any other non-monitor is a window. */
export function shareSurface(
  displaySurface: string | undefined,
): Extract<ShareSurface, "window" | "tab"> {
  return displaySurface === "browser" ? "tab" : "window";
}

/** A canvas frame source, injected so screen tests need no browser video. */
export interface FrameSource {
  grabSmall(): Promise<SmallFrame | null>;
  grabJpeg(): Promise<CapturedImage | null>;
  dispose(): void;
}

export interface ScreenCapture {
  /** Call straight from the Share click: `getDisplayMedia` needs activation. */
  requestShare(): Promise<ShareStartResult>;
  /** Starts scheduling frame reads for `onFrame`. */
  start(onFrame: (frame: CapturedFrame) => void): void;
  /** Stops delivery at once, including an in-flight grab. */
  unwatch(): void;
  /** Resolves after a grab already running has delivered its frame. */
  settle(): Promise<void>;
  pause(): void;
  resume(): void;
  /** Stops the share and releases the stream. Safe when nothing is shared. */
  stopShare(): void;
  dispose(): void;
  onShareStopped(listener: () => void): () => void;
  readonly sharing: boolean;
}

export interface ScreenCaptureOptions {
  config: CaptureConfig;
  /** What each read frame is; `"jpeg"` unless this device has no Nano. */
  read?: ReadFrameKind;
  getDisplayMedia?: GetDisplayMedia;
  createFrameSource?: (stream: MediaStreamLike) => FrameSource;
  createTicker?: () => CaptureTicker;
  now?: () => number;
}

/**
 * The capture schedule. A dedicated Worker in the app, because Chrome's
 * intensive throttling cuts main-thread chained timers to one a minute after
 * five hidden minutes, and the session tab is hidden for the whole session.
 * The draw and every read stay on the main thread (TECH-STACK 7).
 */
export interface CaptureTicker {
  start(intervalMs: number, tick: () => void): void;
  stop(): void;
}

export interface TickerWorker {
  onmessage: ((event: unknown) => void) | null;
  /** Fired asynchronously when the Worker fails after it was created. */
  onerror: ((event: unknown) => void) | null;
  postMessage(message: unknown): void;
  terminate(): void;
}

export interface TickerEnvironment {
  createWorker?: (url: string) => TickerWorker;
  createObjectUrl?: (blob: Blob) => string;
  revokeObjectUrl?: (url: string) => void;
}

const TICKER_WORKER_SOURCE = `
let timer = null;
self.onmessage = (event) => {
  if (timer !== null) clearInterval(timer);
  timer = null;
  const intervalMs = event.data && event.data.intervalMs;
  if (typeof intervalMs === "number" && intervalMs > 0) {
    timer = setInterval(() => self.postMessage("tick"), intervalMs);
  }
};
`;

/** The schedule source: a Worker where available, `setInterval` otherwise. */
export function createWorkerTicker(environment: TickerEnvironment = {}): CaptureTicker {
  const canUseWorker =
    environment.createWorker !== undefined ||
    (typeof Worker !== "undefined" && typeof URL.createObjectURL === "function");
  const createWorker =
    environment.createWorker ?? ((url: string) => new Worker(url) as unknown as TickerWorker);
  const createObjectUrl =
    environment.createObjectUrl ?? ((blob: Blob) => URL.createObjectURL(blob));
  const revokeObjectUrl =
    environment.revokeObjectUrl ?? ((url: string) => URL.revokeObjectURL(url));
  let worker: TickerWorker | null = null;
  let objectUrl: string | null = null;
  let fallback: ReturnType<typeof setInterval> | null = null;
  let activeTick: (() => void) | null = null;
  let activeIntervalMs = 0;

  function releaseWorker(): void {
    if (worker) worker.terminate();
    worker = null;
    if (objectUrl !== null) revokeObjectUrl(objectUrl);
    objectUrl = null;
  }

  function stopPageTicks(): void {
    if (fallback !== null) clearInterval(fallback);
    fallback = null;
  }

  function startPageTicks(): void {
    if (activeTick === null || fallback !== null) return;
    fallback = setInterval(activeTick, activeIntervalMs);
  }

  function stop(): void {
    releaseWorker();
    stopPageTicks();
    activeTick = null;
  }

  return {
    start(intervalMs, tick) {
      stop();
      activeTick = tick;
      activeIntervalMs = intervalMs;
      if (!canUseWorker) {
        startPageTicks();
        return;
      }
      try {
        objectUrl = createObjectUrl(new Blob([TICKER_WORKER_SOURCE], { type: "text/javascript" }));
        const created = createWorker(objectUrl);
        worker = created;
        created.onmessage = () => tick();
        // A CSP-blocked blob Worker fires an async error instead of throwing;
        // without this the session would stop reading the screen.
        created.onerror = () => {
          if (worker !== created) return;
          releaseWorker();
          startPageTicks();
        };
        created.postMessage({ intervalMs });
      } catch {
        releaseWorker();
        startPageTicks();
      }
    },
    stop,
  };
}

function defaultGetDisplayMedia(
  constraints: typeof WHOLE_SCREEN_CONSTRAINTS,
): Promise<MediaStreamLike> {
  // The Screen Capture spec accepts these members; TypeScript's DOM library
  // does not know them yet, so only the call is widened.
  const mediaDevices = navigator.mediaDevices as MediaDevices & {
    getDisplayMedia(options: typeof WHOLE_SCREEN_CONSTRAINTS): Promise<MediaStream>;
  };
  return mediaDevices.getDisplayMedia(constraints);
}

function errorName(error: unknown): string {
  if (typeof error !== "object" || error === null || !("name" in error)) return "";
  return typeof error.name === "string" ? error.name : "";
}

function isCancellation(error: unknown): boolean {
  const name = errorName(error);
  return name === "NotAllowedError" || name === "AbortError";
}

function stopTracks(stream: MediaStreamLike): void {
  for (const track of stream.getTracks()) track.stop();
}

/** The `ended` event or a `readyState` change both mean the user stopped sharing. */
function isEnded(track: ShareTrackLike | null): boolean {
  return track?.readyState === "ended";
}

export function createScreenCapture(options: ScreenCaptureOptions): ScreenCapture {
  const config = options.config;
  const getDisplayMedia = options.getDisplayMedia ?? defaultGetDisplayMedia;
  const readKind = options.read ?? "jpeg";
  const createFrameSource =
    options.createFrameSource ??
    ((shared: MediaStreamLike) => createVideoFrameSource(shared, {}, readKind));
  const createTicker = options.createTicker ?? (() => createWorkerTicker());
  const now = options.now ?? (() => performance.now());

  let stream: MediaStreamLike | null = null;
  let track: ShareTrackLike | null = null;
  let source: FrameSource | null = null;
  let onFrame: ((frame: CapturedFrame) => void) | null = null;
  let ticker: CaptureTicker | null = null;
  let inFlight: Promise<void> | null = null;
  let lastSmall: SmallFrame | null = null;
  let lastReadAt: number | null = null;
  let pendingChanged = false;
  let paused = false;
  let settling = false;
  let disposed = false;
  let sharing = false;
  const stoppedListeners = new Set<() => void>();

  function stopTicker(): void {
    if (ticker !== null) {
      ticker.stop();
      ticker = null;
    }
  }

  function notifyStopped(): void {
    for (const listener of stoppedListeners) listener();
  }

  function releaseShare(notify: boolean): void {
    const wasSharing = sharing;
    sharing = false;
    stopTicker();
    onFrame = null;
    inFlight = null;
    lastSmall = null;
    lastReadAt = null;
    pendingChanged = false;
    paused = false;
    settling = false;

    if (track) track.removeEventListener("ended", handleEnded);
    track = null;
    if (source) {
      source.dispose();
      source = null;
    }
    if (stream) {
      stopTracks(stream);
      stream = null;
    }
    if (notify && wasSharing) notifyStopped();
  }

  function handleEnded(): void {
    if (!sharing) return;
    releaseShare(true);
  }

  async function tick(): Promise<void> {
    if (disposed || paused || settling || onFrame === null || stream === null) return;
    if (inFlight !== null) return;
    if (isEnded(track)) {
      releaseShare(true);
      return;
    }

    const run = (async () => {
      const small = (await source?.grabSmall()) ?? null;
      if (paused || settling || onFrame === null || stream === null) return;

      if (small !== null) {
        const changed =
          lastSmall !== null &&
          isChangeSignificant(
            changedPercent(lastSmall.data, small.data),
            config.changeThresholdPercent,
          );
        if (changed) pendingChanged = true;
        lastSmall = small;
      }

      const current = now();
      if (
        settling ||
        !isReadDue({
          now: current,
          lastReadAt,
          stillFrameIntervalMs: config.stillFrameIntervalSeconds * 1000,
          changed: pendingChanged,
        })
      ) {
        return;
      }

      // Once the JPEG grab has started, `settle()` waits for it: the machine
      // needs the frame that was already being read. A read that has not
      // started yet is not part of the end flow.
      const image = (await source?.grabJpeg()) ?? null;
      if (image === null || paused || onFrame === null || stream === null) {
        image?.bitmap?.close();
        return;
      }

      const changed = pendingChanged || lastReadAt === null;
      pendingChanged = false;
      lastReadAt = current;
      onFrame({ ...image, changed, at: current });
    })();

    inFlight = run;
    try {
      await run;
    } catch {
      // A failed grab is retried on the next tick; it never ends the session.
    } finally {
      if (inFlight === run) inFlight = null;
    }
  }

  function startTicker(): void {
    stopTicker();
    if (stream === null || onFrame === null) return;
    ticker = createTicker();
    ticker.start(config.changeCheckIntervalMs, () => void tick());
    void tick();
  }

  function resume(): void {
    if (stream === null || onFrame === null) return;
    paused = false;
    settling = false;
    lastSmall = null;
    lastReadAt = null;
    pendingChanged = false;
    startTicker();
  }

  return {
    get sharing() {
      return sharing;
    },

    async requestShare() {
      if (disposed) throw new Error("Screen capture has been disposed.");
      // A second picker would leave the first capture running. Stop it first,
      // without telling the session: the caller is replacing the share.
      if (stream !== null) releaseShare(false);

      let granted: MediaStreamLike;
      try {
        granted = await getDisplayMedia(WHOLE_SCREEN_CONSTRAINTS);
      } catch (error) {
        if (isCancellation(error)) return { kind: "cancelled" };
        throw error;
      }

      const [video] = granted.getVideoTracks();
      if (!video) {
        stopTracks(granted);
        return { kind: "cancelled" };
      }

      const surface = video.getSettings().displaySurface;
      if (surface !== "monitor") {
        stopTracks(granted);
        return { kind: "wrong-surface", surface: shareSurface(surface) };
      }

      stream = granted;
      track = video;
      sharing = true;
      video.addEventListener("ended", handleEnded);
      return { kind: "started", surface: "monitor" };
    },

    start(callback) {
      if (disposed || stream === null) return;
      onFrame = callback;
      paused = false;
      settling = false;
      lastSmall = null;
      lastReadAt = null;
      pendingChanged = false;
      source ??= createFrameSource(stream);
      startTicker();
    },

    unwatch() {
      stopTicker();
      onFrame = null;
      pendingChanged = false;
    },

    async settle() {
      settling = true;
      stopTicker();
      if (inFlight !== null) await inFlight;
    },

    pause() {
      paused = true;
      stopTicker();
    },

    resume,

    stopShare() {
      releaseShare(false);
    },

    dispose() {
      disposed = true;
      releaseShare(false);
      stoppedListeners.clear();
    },

    onShareStopped(listener) {
      stoppedListeners.add(listener);
      return () => stoppedListeners.delete(listener);
    },
  };
}

/* -------------------------------------------------------------------------- */
/* The real video + canvas frame source                                        */
/* -------------------------------------------------------------------------- */

interface CanvasContextLike {
  drawImage(
    image: CanvasImageSource,
    dx: number,
    dy: number,
    dWidth: number,
    dHeight: number,
  ): void;
  getImageData(sx: number, sy: number, sw: number, sh: number): ImageData;
}

export interface CanvasLike {
  width: number;
  height: number;
  getContext(contextId: "2d", options?: { willReadFrequently?: boolean }): CanvasContextLike | null;
  convertToBlob?(options?: { type?: string; quality?: number }): Promise<Blob>;
  toBlob?(callback: (blob: Blob | null) => void, type?: string, quality?: number): void;
}

export interface VideoLike {
  srcObject: unknown;
  muted: boolean;
  playsInline: boolean;
  readonly videoWidth: number;
  readonly videoHeight: number;
  play(): Promise<void>;
  pause(): void;
  remove?(): void;
}

export interface FrameSourceEnvironment {
  createVideo?: () => VideoLike;
  createCanvas?: (width: number, height: number) => CanvasLike;
  createBitmap?: (canvas: CanvasLike) => Promise<ImageBitmap>;
}

function defaultBitmap(canvas: CanvasLike): Promise<ImageBitmap> {
  return createImageBitmap(canvas as unknown as ImageBitmapSource);
}

function defaultVideo(): VideoLike {
  // Deliberately not attached to the document: a detached video keeps
  // decoding a MediaStream in a hidden tab (verified in Chrome 158; see
  // TECH-STACK 7.3), so it adds no element to the session page.
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  return video;
}

function defaultCanvas(width: number, height: number): CanvasLike {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

async function canvasToBlob(canvas: CanvasLike): Promise<Blob | null> {
  if (canvas.convertToBlob) {
    return canvas.convertToBlob({ type: "image/jpeg", quality: READ_FRAME_JPEG_QUALITY });
  }
  const toBlob = canvas.toBlob;
  if (!toBlob) return null;
  return new Promise((resolve) => {
    toBlob.call(canvas, (blob) => resolve(blob), "image/jpeg", READ_FRAME_JPEG_QUALITY);
  });
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

/**
 * A frame source over the shared video track (TECH-STACK 7). Change detection
 * reads a small canvas; the JPEG that Nano reads is a separate, downscaled
 * draw so full-resolution pixels never sit in memory.
 */
export function createVideoFrameSource(
  stream: MediaStreamLike,
  environment: FrameSourceEnvironment = {},
  read: ReadFrameKind = "jpeg",
): FrameSource {
  const createVideo = environment.createVideo ?? defaultVideo;
  const createCanvas = environment.createCanvas ?? defaultCanvas;
  const createBitmap = environment.createBitmap ?? defaultBitmap;
  const video = createVideo();
  video.srcObject = stream;
  void video.play().catch(() => undefined);

  // One canvas per frame kind, resized only when the source size changes.
  const canvases: { small: CanvasLike | null; read: CanvasLike | null } = {
    small: null,
    read: null,
  };

  interface DrawnFrame {
    readonly canvas: CanvasLike;
    readonly context: CanvasContextLike;
  }

  function draw(kind: "small" | "read", width: number, height: number): DrawnFrame | null {
    if (!(video.videoWidth > 0) || !(video.videoHeight > 0)) return null;
    let canvas = canvases[kind];
    if (canvas === null) {
      canvas = createCanvas(width, height);
      canvases[kind] = canvas;
    } else if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    // The change check reads its pixels back on every tick. The hint keeps
    // that small canvas on the CPU and silences Chrome's readback warning;
    // the JPEG canvas is only encoded, never read back.
    const context =
      kind === "small"
        ? canvas.getContext("2d", { willReadFrequently: true })
        : canvas.getContext("2d");
    if (!context) return null;
    context.drawImage(video as unknown as CanvasImageSource, 0, 0, width, height);
    return { canvas, context };
  }

  return {
    async grabSmall() {
      const size = downscaleSize(video.videoWidth, video.videoHeight, CHANGE_FRAME_MAX_SIDE);
      if (size.width === 0) return null;
      const drawn = draw("small", size.width, size.height);
      if (!drawn) return null;
      const pixels = drawn.context.getImageData(0, 0, size.width, size.height);
      return {
        width: size.width,
        height: size.height,
        data: new Uint8ClampedArray(pixels.data),
      };
    },

    async grabJpeg() {
      if (read === "bitmap") {
        // No Nano on this device: the frame is only ever a bitmap for the
        // on-device text reader. Nothing is encoded, so there is no image
        // that could be sent anywhere.
        const size = downscaleSize(video.videoWidth, video.videoHeight, TEXT_FRAME_MAX_SIDE);
        if (size.width === 0) return null;
        const drawn = draw("read", size.width, size.height);
        if (!drawn) return null;
        return {
          data: "",
          mimeType: "image/jpeg",
          width: size.width,
          height: size.height,
          bitmap: await createBitmap(drawn.canvas),
        };
      }
      const size = downscaleSize(video.videoWidth, video.videoHeight, READ_FRAME_MAX_SIDE);
      if (size.width === 0) return null;
      const drawn = draw("read", size.width, size.height);
      if (!drawn) return null;
      const blob = await canvasToBlob(drawn.canvas);
      if (!blob) return null;
      return {
        data: await blobToBase64(blob),
        mimeType: "image/jpeg",
        width: size.width,
        height: size.height,
      };
    },

    dispose() {
      video.pause();
      video.srcObject = null;
      video.remove?.();
      canvases.small = null;
      canvases.read = null;
    },
  };
}
