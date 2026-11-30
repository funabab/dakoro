/**
 * When the on-device models load and unload (PRD 9.10, 9.15).
 *
 * - **Eager** (the default): they load in the background once the signed-in
 *   app opens, so they are ready by the time a session starts.
 * - **When starting a session**: nothing loads until the user begins setting
 *   a session up or joins a routine occurrence.
 * - **Unloading**: never, or after they have sat unused for a number of
 *   minutes. A session holds them for as long as it runs, so they are never
 *   unloaded while Buddy is watching.
 *
 * Chrome can unload Gemini Nano on its own and tells nobody, so every setup
 * entry warms it again (`ensure()`); on a model that is still warm that costs
 * a fraction of a second (TECH-STACK 7.1). A model that isn't ready is a
 * loading state, never an error: a failed load leaves the status at `idle`
 * and the next `ensure()` simply tries again.
 *
 * The loader owns no model. It is given the app's one Nano client and the
 * shared voice model, plus its timers, so it runs in Node against stand-ins.
 */

export type ModelStatus = "idle" | "loading" | "ready";

export interface ModelLoaderSettings {
  loading: "eager" | "on-start";
  unloading: "never" | "after-unused";
  /** Minutes unused before unloading; at least 1. */
  unloadAfterMinutes: number;
  /** "Buddy speaks aloud": the voice model is only loaded when it is on. */
  speaksAloud: boolean;
}

export interface ModelLoaderDeps {
  /** Loads and warms Gemini Nano; rejects when it can't run right now. */
  loadNano: () => Promise<void>;
  /** Loads the voice model; rejects when it can't. */
  loadVoice: () => Promise<unknown>;
  /** Frees the voice model's worker and memory. */
  unloadVoice: () => void;
  /** Frees the screen reader when the app owns its memory (the text reader). */
  unloadReader?: () => void;
  setTimer?: (callback: () => void, ms: number) => unknown;
  clearTimer?: (timer: unknown) => void;
  /**
   * How long a re-warm may run before the status says "loading" again. A warm
   * model answers well inside it, so the indicator doesn't flicker each time
   * setup opens.
   */
  rewarmGraceMs?: number;
}

export interface ModelLoader {
  status(): ModelStatus;
  subscribe(listener: () => void): () => void;
  /** The account's settings. With Eager, a started loader loads at once. */
  configure(settings: ModelLoaderSettings): void;
  /** The signed-in app is open and onboarding is done: Eager loads now. */
  start(): void;
  /**
   * Load now: the user opened session setup, joined a routine or started a
   * session. Resolves true once Gemini Nano is warm, false when it could not
   * be loaded; it never rejects.
   */
  ensure(): Promise<boolean>;
  /** A session is using the models. Call the result when it ends. */
  hold(): () => void;
  /** The account signed out: unload and wait for the next `start()`. */
  stop(): void;
}

const DEFAULT_SETTINGS: ModelLoaderSettings = {
  loading: "eager",
  unloading: "never",
  unloadAfterMinutes: 15,
  speaksAloud: true,
};

export function createModelLoader(deps: ModelLoaderDeps): ModelLoader {
  const setTimer = deps.setTimer ?? ((callback, ms) => setTimeout(callback, ms));
  const clearTimer =
    deps.clearTimer ?? ((timer) => clearTimeout(timer as ReturnType<typeof setTimeout>));
  const rewarmGraceMs = deps.rewarmGraceMs ?? 400;

  let settings = DEFAULT_SETTINGS;
  let status: ModelStatus = "idle";
  let started = false;
  let holds = 0;
  let running: Promise<boolean> | null = null;
  let unloadTimer: unknown = null;
  /** Bumped by `stop()` and by an unload, so a late load can't mark it ready. */
  let generation = 0;
  const listeners = new Set<() => void>();

  function setStatus(next: ModelStatus): void {
    if (next === status) return;
    status = next;
    for (const listener of listeners) listener();
  }

  function cancelUnload(): void {
    if (unloadTimer === null) return;
    clearTimer(unloadTimer);
    unloadTimer = null;
  }

  function unload(): void {
    cancelUnload();
    generation += 1;
    deps.unloadVoice();
    deps.unloadReader?.();
    setStatus("idle");
  }

  /** Starts the unused countdown again, from now. */
  function scheduleUnload(): void {
    cancelUnload();
    if (settings.unloading !== "after-unused" || holds > 0 || status !== "ready") return;
    const minutes = Math.max(1, Math.floor(settings.unloadAfterMinutes));
    unloadTimer = setTimer(() => {
      unloadTimer = null;
      if (holds === 0) unload();
    }, minutes * 60_000);
  }

  function ensure(): Promise<boolean> {
    if (running) return running;
    cancelUnload();
    const run = generation;
    // A model that was ready is probably still warm: give the warm-up a
    // moment before saying "loading" again.
    let grace: unknown = null;
    if (status === "ready") {
      grace = setTimer(() => {
        grace = null;
        if (run === generation) setStatus("loading");
      }, rewarmGraceMs);
    } else {
      setStatus("loading");
    }
    const voice = settings.speaksAloud
      ? deps.loadVoice().then(
          () => true,
          () => false,
        )
      : Promise.resolve(true);
    const nano = deps.loadNano().then(
      () => true,
      () => false,
    );
    const current = Promise.all([nano, voice]).then(([nanoReady]) => {
      if (grace !== null) clearTimer(grace);
      if (running === current) running = null;
      if (run !== generation) return false;
      // Buddy's voice is optional: a session goes on in text without it.
      setStatus(nanoReady ? "ready" : "idle");
      scheduleUnload();
      return nanoReady;
    });
    running = current;
    return current;
  }

  return {
    status: () => status,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    configure(next) {
      const before = settings;
      settings = { ...next };
      if (!started) return;
      if (settings.loading === "eager" && before.loading !== "eager" && status === "idle") {
        void ensure();
        return;
      }
      if (settings.speaksAloud && !before.speaksAloud && status === "ready") {
        // The voice is wanted now: load it without touching the status.
        void deps.loadVoice().catch(() => undefined);
      }
      if (!settings.speaksAloud && before.speaksAloud) deps.unloadVoice();
      scheduleUnload();
    },
    start() {
      if (started) return;
      started = true;
      if (settings.loading === "eager") void ensure();
    },
    ensure,
    hold() {
      holds += 1;
      cancelUnload();
      let released = false;
      return () => {
        if (released) return;
        released = true;
        holds = Math.max(0, holds - 1);
        // The session's end is the last time the models were used.
        scheduleUnload();
      };
    },
    stop() {
      started = false;
      holds = 0;
      running = null;
      unload();
    },
  };
}
