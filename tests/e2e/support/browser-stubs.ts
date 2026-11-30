/**
 * Stand-ins for the browser capabilities the test browser doesn't have: Gemini
 * Nano behind Chrome's Prompt API, whole-screen capture, the on-device speech
 * pack, Document Picture-in-Picture and notifications.
 *
 * These replace **browser APIs**, never app code (TECH-STACK 11). The app the
 * specs drive is the real one: its device checks, its Firebase AI Logic calls
 * in ONLY_ON_DEVICE, its screen watcher and its session machine all run as
 * they do for a user, against a `LanguageModel` that answers from a script
 * and a screen share that is a canvas. Nothing here is imported by the app,
 * and the build check fails if the `__dakoroTest` name ever reaches `dist`.
 *
 * `installBrowserStubs` runs inside the page before any app script (a
 * Playwright init script), so it must be self-contained: it may only use its
 * argument and the page's own globals.
 */

export type NanoState = "available" | "downloadable" | "unavailable" | "none";
export type SpeechPackState = "ready" | "missing" | "unsupported";
export type ShareSurface = "monitor" | "window" | "browser" | "cancel";
export type FrameVerdict = "on-task" | "off-task" | "unsure";

export interface BrowserStubOptions {
  /** `LanguageModel.availability()`; "none" leaves the Prompt API out. */
  nano: NanoState;
  /** Milliseconds between the four download progress events. */
  nanoDownloadStepMs: number;
  /** The Nano download rejects after two progress events. */
  nanoDownloadFails: boolean;
  /** Chrome's on-device speech pack. */
  speech: SpeechPackState;
  /** `SpeechRecognition.install()` resolves false. */
  speechInstallFails: boolean;
  /** `Notification.permission` before anything is asked. */
  notifications: NotificationPermission;
  /** What the permission prompt answers. */
  notificationAnswer: NotificationPermission;
  /** What the first screen share is; later ones are whole-screen. */
  share: ShareSurface;
  /** Whether `documentPictureInPicture.requestWindow()` opens a window. */
  buddyWindow: "opens" | "refuses" | "none";
  /** No Workers: every timer then runs on the page, where Playwright's clock reaches. */
  workers: boolean;
  /** How Nano reads each frame until a spec says otherwise. */
  reading: FrameVerdict;
  /** What Nano writes for Buddy's replies. */
  buddyReply: string;
  /** The key names Nano prepares from a goal. */
  keyNames: string[];
  /**
   * Whether the browser reports itself as desktop Chrome. A browser without
   * Gemini Nano only gets the cloud reader when it is; anything else keeps
   * the block screen (PRD 9.1). The test browser is desktop Chrome, so
   * `false` reports a brand list with no Chromium in it, as a browser that
   * is not built on Chromium would: Edge, Brave, Opera and Vivaldi count as
   * desktop Chrome for this gate (owner, 2026-11-30).
   */
  desktopChrome: boolean;
  /**
   * What Nano answers when it stands in for the cloud judge (PRD 9.7), or
   * null to answer with Buddy's words, which is not a verdict.
   */
  nanoJudge: { verdict: "done" | "not-done" | "unclear"; summary: string } | null;
}

export const DEFAULT_BROWSER: BrowserStubOptions = {
  nano: "available",
  nanoDownloadStepMs: 150,
  nanoDownloadFails: false,
  speech: "ready",
  speechInstallFails: false,
  notifications: "granted",
  notificationAnswer: "granted",
  share: "monitor",
  buddyWindow: "refuses",
  workers: true,
  reading: "on-task",
  buddyReply: "Sounds like a plan. I'm right here.",
  keyNames: ["electricity bill", "billing page"],
  desktopChrome: true,
  nanoJudge: null,
};

/** What a spec can read and change while the page runs. */
export interface DakoroTestBrowser {
  /** How Nano reads the frames from now on. */
  setReading(verdict: FrameVerdict): void;
  /** Frames Nano has been asked to read. */
  frames(): number;
  /** The text of every prompt Nano received, oldest first. */
  prompts(): string[];
  /** How many prompts carried an image (the screen frames). */
  imagePrompts(): number;
  /** Makes Nano unavailable (Chrome removed the model), or brings it back. */
  setNano(state: NanoState): void;
  setBuddyReply(text: string): void;
  /** What the next screen shares are, in order; after them, the whole screen. */
  setShares(surfaces: ShareSurface[]): void;
  /** Chrome's "Stop sharing" bar. */
  stopSharing(): void;
  shares(): number;
  /** Whether any shared screen is still being captured. */
  sharing(): boolean;
  /** Notifications the page has shown, oldest first. */
  notifications(): { title: string; body: string; tag: string; silent: boolean }[];
  /** Clicks the newest notification. */
  clickNotification(): void;
  /** Whether Buddy's window opens from now on. */
  setBuddyWindow(mode: "opens" | "refuses"): void;
  /** The user closes Buddy's window. */
  closeBuddyWindow(): void;
  /** Whether Chrome's next speech pack install fails. */
  setSpeechInstallFails(fails: boolean): void;
  /** Finishes the voice turn with these words, as Chrome would. */
  say(text: string): void;
  /** Whether Chrome is listening right now. */
  listening(): boolean;
}

declare global {
  interface Window {
    __dakoroTest?: DakoroTestBrowser;
  }
}

/** Runs in the page. Keep it self-contained. */
export function installBrowserStubs(options: BrowserStubOptions): void {
  const PREFIX = "__dakoroTest:";
  // Device state that a real browser keeps across reloads (a downloaded
  // model, an installed pack, a granted permission) is kept the same way.
  const remembered = (key: string, fallback: string): string => {
    try {
      return window.localStorage.getItem(PREFIX + key) ?? fallback;
    } catch {
      return fallback;
    }
  };
  const remember = (key: string, value: string): void => {
    try {
      window.localStorage.setItem(PREFIX + key, value);
    } catch {
      // The value still holds for this page.
    }
  };
  const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
  // Several of these are read-only accessors on Window in Chrome, where a
  // plain assignment is silently ignored: define the property instead.
  const provide = (name: string, value: unknown): void => {
    Object.defineProperty(window, name, { configurable: true, writable: true, value });
  };
  const remove = (name: string): void => {
    Object.defineProperty(window, name, { configurable: true, writable: true, value: undefined });
  };

  const state = {
    reading: options.reading,
    buddyReply: options.buddyReply,
    frames: 0,
    imagePrompts: 0,
    prompts: [] as string[],
    nextShare: [options.share] as string[],
    shares: 0,
    tracks: [] as MediaStreamTrack[],
    notifications: [] as {
      title: string;
      body: string;
      tag: string;
      silent: boolean;
      target: EventTarget & { onclick: ((event: Event) => void) | null };
    }[],
    buddyWindow: options.buddyWindow,
    speechInstallFails: options.speechInstallFails,
    buddyFrame: null as HTMLIFrameElement | null,
    recognition: null as null | {
      onstart: ((event: Event) => void) | null;
      onend: ((event: Event) => void) | null;
      onresult: ((event: unknown) => void) | null;
      onspeechstart: ((event: Event) => void) | null;
      onspeechend: ((event: Event) => void) | null;
    },
  };

  // ------------------------------------------------------------ Browser brand
  if (!options.desktopChrome) {
    Object.defineProperty(navigator, "userAgentData", {
      configurable: true,
      value: {
        brands: [{ brand: "Not-A.Brand", version: "99" }],
        mobile: false,
        platform: "Windows",
      },
    });
  }

  // ---------------------------------------------------------------- Workers
  if (!options.workers) {
    // The session's timers and the screen ticker fall back to page timers
    // when a Worker can't be made (TECH-STACK 5.1), which is what lets a spec
    // move time with Playwright's clock.
    provide(
      "Worker",
      class {
        constructor() {
          throw new Error("Workers are off in this test.");
        }
      },
    );
  }

  // -------------------------------------------------------- Chrome's Prompt API
  if (options.nano !== "none") {
    const availability = () => remembered("nano", options.nano);
    const textOf = (contents: unknown): { text: string; image: boolean } => {
      let text = "";
      let image = false;
      const visit = (value: unknown): void => {
        if (typeof value === "string") {
          text += `${value}\n`;
          return;
        }
        if (Array.isArray(value)) {
          for (const item of value) visit(item);
          return;
        }
        if (typeof value !== "object" || value === null) return;
        const part = value as { type?: string; value?: unknown; content?: unknown };
        if (part.type === "image") image = true;
        else if (part.type === "text") visit(part.value);
        if (part.content !== undefined) visit(part.content);
      };
      visit(contents);
      return { text, image };
    };
    const answer = (contents: unknown, promptOptions: unknown): string => {
      const { text, image } = textOf(contents);
      state.prompts.push(text);
      if (image) state.imagePrompts += 1;
      const constraint = JSON.stringify(
        (promptOptions as { responseConstraint?: unknown } | undefined)?.responseConstraint ?? "",
      );
      if (constraint.includes("keyNames")) return JSON.stringify({ keyNames: options.keyNames });
      if (constraint.includes("not-done")) {
        return options.nanoJudge ? JSON.stringify(options.nanoJudge) : state.buddyReply;
      }
      if (constraint.includes("on-task")) {
        state.frames += 1;
        return JSON.stringify({ verdict: state.reading });
      }
      if (text.includes("Reply with the single word OK")) return "OK";
      return state.buddyReply;
    };
    const unavailable = () =>
      new DOMException("The on-device model is not available.", "InvalidStateError");

    class Session {
      async prompt(contents: unknown, promptOptions?: unknown): Promise<string> {
        if (availability() !== "available") throw unavailable();
        await wait(20);
        return answer(contents, promptOptions);
      }
      promptStreaming(contents: unknown, promptOptions?: unknown): ReadableStream<string> {
        if (availability() !== "available") throw unavailable();
        const full = answer(contents, promptOptions);
        // Sentence by sentence, as the model writes them.
        const pieces = full.match(/[^.!?]+[.!?]*\s*/g) ?? [full];
        let index = 0;
        return new ReadableStream<string>({
          async pull(controller) {
            await wait(30);
            const piece = pieces[index];
            index += 1;
            if (piece === undefined) controller.close();
            else controller.enqueue(piece);
          },
        });
      }
      destroy(): void {}
    }

    provide("LanguageModel", {
      availability: async () => availability(),
      async create(createOptions?: {
        monitor?: (monitor: EventTarget) => void;
        signal?: AbortSignal;
      }) {
        const current = availability();
        if (current === "unavailable") throw unavailable();
        if (current !== "available") {
          const monitor = new EventTarget();
          createOptions?.monitor?.(monitor);
          const steps = [0.1, 0.4, 0.8, 1];
          for (let index = 0; index < steps.length; index += 1) {
            await wait(options.nanoDownloadStepMs);
            if (createOptions?.signal?.aborted) throw new DOMException("Aborted", "AbortError");
            if (options.nanoDownloadFails && index === 2) {
              throw new Error("Chrome stopped the download.");
            }
            monitor.dispatchEvent(
              Object.assign(new Event("downloadprogress"), { loaded: steps[index] }),
            );
          }
          remember("nano", "available");
        }
        return new Session();
      },
    });
  } else {
    remove("LanguageModel");
  }

  // ------------------------------------------------------------ Screen capture
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 360;
  const context = canvas.getContext("2d");
  let painted = 0;
  // A screen that keeps changing, so the watcher always has a frame to read.
  setInterval(() => {
    if (!context) return;
    painted += 1;
    context.fillStyle = painted % 2 === 0 ? "#f6efe6" : "#2a2140";
    context.fillRect(0, 0, 640, 360);
    context.fillStyle = painted % 2 === 0 ? "#2a2140" : "#f6efe6";
    context.fillRect((painted * 37) % 400, 40, 220, 220);
  }, 300);

  if (navigator.mediaDevices) {
    const getDisplayMedia = async () => {
      state.shares += 1;
      const surface = state.nextShare.shift() ?? "monitor";
      if (surface === "cancel") {
        throw new DOMException("Permission denied by user", "NotAllowedError");
      }
      const stream = canvas.captureStream(5);
      const track = stream.getVideoTracks()[0];
      if (track) {
        const settings = track.getSettings.bind(track);
        track.getSettings = () => ({ ...settings(), displaySurface: surface });
        state.tracks.push(track);
      }
      return stream;
    };
    Object.defineProperty(navigator.mediaDevices, "getDisplayMedia", {
      configurable: true,
      writable: true,
      value: getDisplayMedia,
    });
  }

  // -------------------------------------------------------------- Notifications
  class TestNotification extends EventTarget {
    static get permission(): NotificationPermission {
      return remembered("notifications", options.notifications) as NotificationPermission;
    }
    static async requestPermission(): Promise<NotificationPermission> {
      remember("notifications", options.notificationAnswer);
      return options.notificationAnswer;
    }
    // No field initialisers anywhere in this file: the transpiler turns them
    // into calls to helpers that exist in the test process, not in the page.
    declare onclick: ((event: Event) => void) | null;
    declare onshow: ((event: Event) => void) | null;
    declare onclose: ((event: Event) => void) | null;
    declare onerror: ((event: Event) => void) | null;
    declare readonly title: string;
    constructor(title: string, init: NotificationOptions = {}) {
      super();
      Object.assign(this, { title, onclick: null, onshow: null, onclose: null, onerror: null });
      state.notifications.push({
        title,
        body: init.body ?? "",
        tag: init.tag ?? "",
        silent: init.silent === true,
        target: this,
      });
    }
    close(): void {}
  }
  provide("Notification", TestNotification);

  // ------------------------------------------------------------- Speech pack
  if (options.speech === "unsupported") {
    remove("SpeechRecognition");
    remove("webkitSpeechRecognition");
  } else {
    class Recognition {
      static async available(): Promise<string> {
        return remembered("speech", options.speech) === "ready" ? "available" : "downloadable";
      }
      static async install(): Promise<boolean> {
        await wait(150);
        if (state.speechInstallFails) return false;
        remember("speech", "ready");
        return true;
      }
      declare processLocally: boolean;
      declare lang: string;
      declare continuous: boolean;
      declare interimResults: boolean;
      declare maxAlternatives: number;
      declare quality: string;
      declare onstart: ((event: Event) => void) | null;
      declare onend: ((event: Event) => void) | null;
      declare onresult: ((event: unknown) => void) | null;
      declare onerror: ((event: unknown) => void) | null;
      declare onspeechstart: ((event: Event) => void) | null;
      declare onspeechend: ((event: Event) => void) | null;
      constructor() {
        Object.assign(this, {
          processLocally: false,
          lang: "",
          continuous: false,
          interimResults: false,
          maxAlternatives: 1,
          quality: "command",
          onstart: null,
          onend: null,
          onresult: null,
          onerror: null,
          onspeechstart: null,
          onspeechend: null,
        });
      }
      start(): void {
        state.recognition = this;
        setTimeout(() => this.onstart?.(new Event("start")), 0);
      }
      stop(): void {
        if (state.recognition === this) state.recognition = null;
        setTimeout(() => this.onend?.(new Event("end")), 0);
      }
      abort(): void {
        if (state.recognition === this) state.recognition = null;
        setTimeout(() => this.onend?.(new Event("end")), 0);
      }
    }
    provide("SpeechRecognition", Recognition);
    provide("webkitSpeechRecognition", Recognition);
  }

  // ------------------------------------------------------------ Buddy's window
  if (options.buddyWindow === "none") {
    remove("documentPictureInPicture");
  } else {
    // Closes the open window, or only `only` when given: a window's own
    // `close()` must never close the one that replaced it.
    const closeFrame = (only?: HTMLIFrameElement) => {
      const frame = state.buddyFrame;
      if (!frame || (only && only !== frame)) return;
      state.buddyFrame = null;
      frame.contentWindow?.dispatchEvent(new Event("pagehide"));
      frame.remove();
    };
    provide("documentPictureInPicture", {
      async requestWindow() {
        if (state.buddyWindow !== "opens") {
          throw new DOMException("Document PiP needs a user gesture.", "NotAllowedError");
        }
        closeFrame();
        const frame = document.createElement("iframe");
        frame.title = "Buddy's window";
        frame.setAttribute("data-testid", "buddy-window");
        frame.style.cssText =
          "position:fixed;right:8px;bottom:8px;width:300px;height:136px;border:0;z-index:2147483647;background:#fff";
        document.body.append(frame);
        state.buddyFrame = frame;
        const opened = frame.contentWindow;
        if (!opened) throw new Error("The test window could not be made.");
        opened.close = () => closeFrame(frame);
        return opened;
      },
    });
  }

  window.__dakoroTest = {
    setReading(verdict) {
      state.reading = verdict;
    },
    frames: () => state.frames,
    prompts: () => [...state.prompts],
    imagePrompts: () => state.imagePrompts,
    setNano(next) {
      remember("nano", next);
    },
    setBuddyReply(text) {
      state.buddyReply = text;
    },
    setShares(surfaces) {
      state.nextShare = [...surfaces];
    },
    stopSharing() {
      for (const track of state.tracks) {
        track.stop();
        track.dispatchEvent(new Event("ended"));
      }
      state.tracks.length = 0;
    },
    shares: () => state.shares,
    sharing: () => state.tracks.some((track) => track.readyState === "live"),
    notifications: () =>
      state.notifications.map(({ title, body, tag, silent }) => ({ title, body, tag, silent })),
    clickNotification() {
      const last = state.notifications.at(-1);
      last?.target.onclick?.(new Event("click"));
    },
    setBuddyWindow(mode) {
      state.buddyWindow = mode;
    },
    closeBuddyWindow() {
      state.buddyFrame?.contentWindow?.close();
    },
    setSpeechInstallFails(fails) {
      state.speechInstallFails = fails;
    },
    say(text) {
      const recognition = state.recognition;
      if (!recognition) return;
      state.recognition = null;
      recognition.onspeechstart?.(new Event("speechstart"));
      const result = Object.assign([{ transcript: text, confidence: 1 }], { isFinal: true });
      recognition.onresult?.({ resultIndex: 0, results: [result] });
      recognition.onspeechend?.(new Event("speechend"));
      recognition.onend?.(new Event("end"));
    },
    listening: () => state.recognition !== null,
  };
}
