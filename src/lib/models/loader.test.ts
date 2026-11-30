import { describe, expect, it, vi } from "vitest";
import { createModelLoader, type ModelLoaderSettings } from "./loader";

const EAGER: ModelLoaderSettings = {
  loading: "eager",
  unloading: "never",
  unloadAfterMinutes: 15,
  speaksAloud: true,
};

/** A promise the test settles by hand. */
function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

/** Timers the test fires by hand, in minutes. */
function timers() {
  let id = 0;
  const pending = new Map<number, { callback: () => void; ms: number }>();
  return {
    setTimer: (callback: () => void, ms: number) => {
      id += 1;
      pending.set(id, { callback, ms });
      return id;
    },
    clearTimer: (timer: unknown) => {
      pending.delete(timer as number);
    },
    /** Fires every timer of exactly this length. */
    fire(ms: number) {
      for (const [key, timer] of [...pending]) {
        if (timer.ms !== ms) continue;
        pending.delete(key);
        timer.callback();
      }
    },
    lengths: () => [...pending.values()].map((timer) => timer.ms),
  };
}

function setup(settings: ModelLoaderSettings = EAGER) {
  const clock = timers();
  const loadNano = vi.fn<() => Promise<void>>(async () => undefined);
  const loadVoice = vi.fn<() => Promise<unknown>>(async () => undefined);
  const unloadVoice = vi.fn();
  const loader = createModelLoader({ loadNano, loadVoice, unloadVoice, ...clock });
  loader.configure(settings);
  return { loader, loadNano, loadVoice, unloadVoice, clock };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("the model loader (PRD 9.10)", () => {
  it("loads nothing until the signed-in app starts it", () => {
    const { loader, loadNano, loadVoice } = setup();
    expect(loader.status()).toBe("idle");
    expect(loadNano).not.toHaveBeenCalled();
    expect(loadVoice).not.toHaveBeenCalled();
  });

  it("Eager loads both models in the background as soon as the app opens", async () => {
    const { loader, loadNano, loadVoice } = setup();
    const seen: string[] = [];
    loader.subscribe(() => seen.push(loader.status()));

    loader.start();
    expect(loader.status()).toBe("loading");
    await settle();

    expect(loadNano).toHaveBeenCalledTimes(1);
    expect(loadVoice).toHaveBeenCalledTimes(1);
    expect(loader.status()).toBe("ready");
    expect(seen).toEqual(["loading", "ready"]);
  });

  it("When starting a session waits for setup to open", async () => {
    const { loader, loadNano } = setup({ ...EAGER, loading: "on-start" });
    loader.start();
    expect(loader.status()).toBe("idle");
    expect(loadNano).not.toHaveBeenCalled();

    await expect(loader.ensure()).resolves.toBe(true);
    expect(loader.status()).toBe("ready");
  });

  it("leaves the voice model alone when Buddy doesn't speak aloud", async () => {
    const { loader, loadVoice } = setup({ ...EAGER, speaksAloud: false });
    loader.start();
    await settle();
    expect(loadVoice).not.toHaveBeenCalled();
    expect(loader.status()).toBe("ready");
  });

  it("is ready without the voice: a session goes on in text", async () => {
    const { loader, loadVoice } = setup();
    loadVoice.mockRejectedValueOnce(new Error("no voice"));
    loader.start();
    await settle();
    expect(loader.status()).toBe("ready");
  });

  it("shows a model that can't load as not loaded, never as an error, and tries again", async () => {
    const { loader, loadNano } = setup({ ...EAGER, loading: "on-start" });
    loader.start();
    loadNano.mockRejectedValueOnce(new Error("Gemini Nano is not available"));

    await expect(loader.ensure()).resolves.toBe(false);
    expect(loader.status()).toBe("idle");

    await expect(loader.ensure()).resolves.toBe(true);
    expect(loader.status()).toBe("ready");
  });

  it("warms Nano again each time setup opens, without flickering while it is warm", async () => {
    const { loader, loadNano, clock } = setup();
    loader.start();
    await settle();
    expect(loader.status()).toBe("ready");

    // Chrome can unload Nano on its own, so opening setup always warms it.
    const again = loader.ensure();
    expect(loadNano).toHaveBeenCalledTimes(2);
    // A warm model answers inside the grace: the indicator never moved.
    expect(loader.status()).toBe("ready");
    await again;
    expect(loader.status()).toBe("ready");
    expect(clock.lengths()).toEqual([]);
  });

  it("says loading when the re-warm is slow, because Chrome had unloaded it", async () => {
    const { loader, loadNano, clock } = setup();
    loader.start();
    await settle();

    const slow = deferred();
    loadNano.mockReturnValueOnce(slow.promise);
    const again = loader.ensure();
    clock.fire(400);
    expect(loader.status()).toBe("loading");

    slow.resolve();
    await again;
    expect(loader.status()).toBe("ready");
  });

  it("shares one load between callers", async () => {
    const { loader, loadNano } = setup({ ...EAGER, loading: "on-start" });
    loader.start();
    const [first, second] = [loader.ensure(), loader.ensure()];
    expect(first).toBe(second);
    await first;
    expect(loadNano).toHaveBeenCalledTimes(1);
  });
});

describe("unloading (PRD 9.15)", () => {
  const AFTER_FIVE: ModelLoaderSettings = {
    ...EAGER,
    unloading: "after-unused",
    unloadAfterMinutes: 5,
  };

  it("Never keeps the models for as long as the app is open", async () => {
    const { loader, clock, unloadVoice } = setup();
    loader.start();
    await settle();
    expect(clock.lengths()).toEqual([]);
    expect(unloadVoice).not.toHaveBeenCalled();
  });

  it("unloads after the set minutes unused, and loads again when needed", async () => {
    const { loader, clock, unloadVoice, loadNano } = setup(AFTER_FIVE);
    loader.start();
    await settle();
    expect(clock.lengths()).toEqual([5 * 60_000]);

    clock.fire(5 * 60_000);
    expect(unloadVoice).toHaveBeenCalledTimes(1);
    expect(loader.status()).toBe("idle");

    await loader.ensure();
    expect(loadNano).toHaveBeenCalledTimes(2);
    expect(loader.status()).toBe("ready");
  });

  it("never unloads while a session holds the models", async () => {
    const { loader, clock, unloadVoice } = setup(AFTER_FIVE);
    loader.start();
    await settle();

    const release = loader.hold();
    // Watching: the countdown is off for as long as the session runs.
    expect(clock.lengths()).toEqual([]);
    clock.fire(5 * 60_000);
    expect(unloadVoice).not.toHaveBeenCalled();
    expect(loader.status()).toBe("ready");

    // The session's end is the last use: the countdown starts from there.
    release();
    expect(clock.lengths()).toEqual([5 * 60_000]);
    clock.fire(5 * 60_000);
    expect(loader.status()).toBe("idle");
  });

  it("counts from the last use, not the first", async () => {
    const { loader, clock } = setup(AFTER_FIVE);
    loader.start();
    await settle();
    await loader.ensure();
    // One countdown, restarted by the use: never two.
    expect(clock.lengths()).toEqual([5 * 60_000]);
  });

  it("never unloads sooner than a minute", async () => {
    const { loader, clock } = setup({ ...AFTER_FIVE, unloadAfterMinutes: 0 });
    loader.start();
    await settle();
    expect(clock.lengths()).toEqual([60_000]);
  });

  it("follows a setting changed while the app is open", async () => {
    const { loader, clock, unloadVoice, loadVoice } = setup();
    loader.start();
    await settle();

    loader.configure(AFTER_FIVE);
    expect(clock.lengths()).toEqual([5 * 60_000]);
    loader.configure(EAGER);
    expect(clock.lengths()).toEqual([]);

    // Turning speech off frees the voice at once; turning it on loads it.
    loader.configure({ ...EAGER, speaksAloud: false });
    expect(unloadVoice).toHaveBeenCalledTimes(1);
    loader.configure(EAGER);
    expect(loadVoice).toHaveBeenCalledTimes(2);
  });

  it("switching to Eager loads at once", async () => {
    const { loader, loadNano } = setup({ ...EAGER, loading: "on-start" });
    loader.start();
    expect(loadNano).not.toHaveBeenCalled();
    loader.configure(EAGER);
    expect(loader.status()).toBe("loading");
    await settle();
    expect(loader.status()).toBe("ready");
  });

  it("unloads on sign-out and ignores a load that lands afterwards", async () => {
    const { loader, loadNano, unloadVoice } = setup();
    const slow = deferred();
    loadNano.mockReturnValueOnce(slow.promise);
    loader.start();
    expect(loader.status()).toBe("loading");

    loader.stop();
    expect(unloadVoice).toHaveBeenCalledTimes(1);
    expect(loader.status()).toBe("idle");

    slow.resolve();
    await settle();
    // The account that asked is gone: its load must not mark anything ready.
    expect(loader.status()).toBe("idle");
  });
});
