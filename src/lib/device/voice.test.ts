import { createRequire } from "node:module";
import { DEFAULT_MODEL, type LoadProgress } from "phonon-tts";
import { describe, expect, it, vi } from "vitest";
import {
  type CacheLike,
  type CacheStorageLike,
  createVoiceModelAdapter,
  downloadVoiceModel,
  isVoiceModelReady,
  VOICE_CACHE_NAME,
  VOICE_LOAD_OPTIONS,
  VOICE_NOT_CACHED_MESSAGE,
  type VoiceModelLoader,
} from "./voice";

/**
 * phonon-tts keeps `fetch.js` out of its exports map, so its file store is
 * loaded by path. Tests use the installed code itself, not copies of its cache
 * layout or URL encoding.
 */
const require = createRequire(import.meta.url);
const phononFetch = require("../../../node_modules/phonon-tts/fetch.js") as {
  readonly CACHE_NAME: string;
  fetchBytes(url: string, options?: { cache?: boolean }): Promise<Uint8Array>;
  storeBytes(url: string, bytes: ArrayBuffer | Uint8Array): Promise<boolean>;
};
const phononHub = require("../../../node_modules/phonon-tts/hub.js") as {
  resolveHubModel(source: string): Promise<{
    readonly weights: { readonly q8?: string; readonly f32?: string };
    readonly tokenizer: string;
    readonly config: string;
    readonly voices: Readonly<Record<string, string>>;
    readonly defaultVoice?: string;
  }>;
};

// Pinned by phonon-tts 0.7.1; the readiness check reads this commit's URLs.
const SHA = "92741c5b07d085ff840e26fea8ce43110b87852f";
const HUB_API = `https://huggingface.co/api/models/gradium/phonon-31m-en/revision/${SHA}`;
const fileUrl = (name: string) =>
  `https://huggingface.co/gradium/phonon-31m-en/resolve/${SHA}/${name}`;

const hubInfo = {
  sha: SHA,
  siblings: [
    { rfilename: "config.json" },
    { rfilename: "tokenizer.json" },
    { rfilename: "model.q8.gguf" },
    { rfilename: "model.safetensors" },
    { rfilename: "default-voice.safetensors" },
  ],
};

const cachedFiles: Record<string, unknown> = {
  [fileUrl("config.json")]: true,
  [fileUrl("tokenizer.json")]: true,
  [fileUrl("model.q8.gguf")]: true,
  [fileUrl("default-voice.safetensors")]: true,
};

function emptyCache(): CacheLike {
  return {
    match: async () => undefined,
    keys: async () => [],
  };
}

function fakeCache(entries: Record<string, unknown>): CacheLike {
  return {
    async match(request) {
      if (!(request in entries)) return undefined;
      const value = entries[request];
      return {
        json: async () => {
          if (value instanceof Error) throw value;
          return value;
        },
      };
    },
    async keys() {
      return Object.keys(entries).map((url) => ({ url }));
    },
  };
}

function fakeStorage(
  cache: CacheLike,
  options: { name?: string; keys?: () => Promise<readonly string[]> } = {},
): CacheStorageLike {
  const name = options.name ?? VOICE_CACHE_NAME;
  return {
    keys: options.keys ?? (async () => [name]),
    open: async (opened) => (opened === name ? cache : emptyCache()),
  };
}

/** A Cache API good enough for phonon-tts's store and for the readiness check. */
class MemoryCache {
  readonly entries = new Map<string, Response>();

  async match(request: string): Promise<Response | undefined> {
    return this.entries.get(request)?.clone();
  }

  async put(request: string, response: Response): Promise<void> {
    this.entries.set(request, response.clone());
  }

  async keys(): Promise<{ url: string }[]> {
    return [...this.entries.keys()].map((url) => ({ url }));
  }
}

class MemoryCacheStorage {
  readonly stores = new Map<string, MemoryCache>();

  async keys(): Promise<string[]> {
    return [...this.stores.keys()];
  }

  async open(name: string): Promise<MemoryCache> {
    let cache = this.stores.get(name);
    if (!cache) {
      cache = new MemoryCache();
      this.stores.set(name, cache);
    }
    return cache;
  }

  async delete(name: string): Promise<boolean> {
    return this.stores.delete(name);
  }
}

describe("isVoiceModelReady", () => {
  it("uses the pinned default model", () => {
    expect(DEFAULT_MODEL).toContain(SHA);
  });

  it("is false without the Cache API", async () => {
    await expect(isVoiceModelReady({ caches: undefined })).resolves.toBe(false);
  });

  it("is false for an empty cache", async () => {
    await expect(isVoiceModelReady({ caches: fakeStorage(fakeCache({})) })).resolves.toBe(false);
  });

  it("is true when the Hub answer and every required file are cached", async () => {
    const cache = fakeCache({ [HUB_API]: hubInfo, ...cachedFiles });
    await expect(isVoiceModelReady({ caches: fakeStorage(cache) })).resolves.toBe(true);
  });

  it("is false when one required file is missing", async () => {
    const { [fileUrl("model.q8.gguf")]: _missing, ...partial } = cachedFiles;
    const cache = fakeCache({ [HUB_API]: hubInfo, ...partial });
    await expect(isVoiceModelReady({ caches: fakeStorage(cache) })).resolves.toBe(false);
  });

  it("uses model.safetensors when the repo has no q8 file", async () => {
    const info = {
      sha: SHA,
      siblings: [
        { rfilename: "config.json" },
        { rfilename: "tokenizer.json" },
        { rfilename: "model.safetensors" },
        { rfilename: "default-voice.safetensors" },
      ],
    };
    const cache = fakeCache({
      [HUB_API]: info,
      ...cachedFiles,
      [fileUrl("model.safetensors")]: true,
    });
    await expect(isVoiceModelReady({ caches: fakeStorage(cache) })).resolves.toBe(true);
  });

  it("finds the files when the cached Hub answer is gone", async () => {
    const cache = fakeCache(cachedFiles);
    await expect(isVoiceModelReady({ caches: fakeStorage(cache) })).resolves.toBe(true);
  });

  it("accepts the default voice from the voices directory", async () => {
    const { [fileUrl("default-voice.safetensors")]: _top, ...rest } = cachedFiles;
    const cache = fakeCache({ ...rest, [fileUrl("voices/default.safetensors")]: true });
    await expect(isVoiceModelReady({ caches: fakeStorage(cache) })).resolves.toBe(true);
  });

  it("does not accept another voice in place of the default", async () => {
    const { [fileUrl("default-voice.safetensors")]: _top, ...rest } = cachedFiles;
    const cache = fakeCache({ ...rest, [fileUrl("voices/Freya.safetensors")]: true });
    await expect(isVoiceModelReady({ caches: fakeStorage(cache) })).resolves.toBe(false);
  });

  it("ignores caches that are not phonon-tts's", async () => {
    const cache = fakeCache(cachedFiles);
    await expect(
      isVoiceModelReady({ caches: fakeStorage(cache, { name: "some-other-cache" }) }),
    ).resolves.toBe(false);
  });

  it("ignores an orphaned cache from an older phonon-tts", async () => {
    const cache = fakeCache({ [HUB_API]: hubInfo, ...cachedFiles });
    await expect(
      isVoiceModelReady({ caches: fakeStorage(cache, { name: "phonon-tts-v0" }) }),
    ).resolves.toBe(false);
  });

  it("matches the installed phonon-tts's cache name", () => {
    expect(VOICE_CACHE_NAME).toBe(phononFetch.CACHE_NAME);
  });

  it("is false when the Hub answer is corrupt and the files are gone", async () => {
    const cache = fakeCache({ [HUB_API]: new Error("not json") });
    await expect(isVoiceModelReady({ caches: fakeStorage(cache) })).resolves.toBe(false);
  });

  it("is false when storage is blocked", async () => {
    const storage = fakeStorage(fakeCache({}), {
      keys: async () => {
        throw new DOMException("Blocked", "SecurityError");
      },
    });
    await expect(isVoiceModelReady({ caches: storage })).resolves.toBe(false);
  });
});

describe("isVoiceModelReady with phonon-tts's own cache", () => {
  it("reads the files the package stores, and misses them once deleted", async () => {
    const storage = new MemoryCacheStorage();
    const files = new Map<string, ArrayBuffer>([
      [fileUrl("config.json"), new Uint8Array([1]).buffer],
      [fileUrl("tokenizer.json"), new Uint8Array([2]).buffer],
      [fileUrl("model.q8.gguf"), new Uint8Array([3]).buffer],
      [fileUrl("default-voice.safetensors"), new Uint8Array([4]).buffer],
    ]);

    vi.stubGlobal("caches", storage);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        if (url === HUB_API) return new Response(JSON.stringify(hubInfo));
        const bytes = files.get(url);
        if (!bytes) return new Response("not found", { status: 404 });
        return new Response(bytes, {
          headers: { "content-length": String(bytes.byteLength) },
        });
      }),
    );

    try {
      const spec = await phononHub.resolveHubModel(DEFAULT_MODEL);
      const voiceName = spec.defaultVoice ?? "";
      const voice = spec.voices[voiceName];

      await phononFetch.fetchBytes(spec.config);
      await phononFetch.fetchBytes(spec.tokenizer);
      await phononFetch.fetchBytes(spec.weights.q8 ?? "");
      await phononFetch.storeBytes(voice ?? "", new Uint8Array([5]));

      await expect(isVoiceModelReady({ caches: storage })).resolves.toBe(true);

      storage.stores.get(phononFetch.CACHE_NAME)?.entries.delete(spec.weights.q8 ?? "");
      await expect(isVoiceModelReady({ caches: storage })).resolves.toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("VOICE_LOAD_OPTIONS", () => {
  it("pins the single-thread CPU build", () => {
    expect(VOICE_LOAD_OPTIONS).toEqual({ lang: "en", threads: 1, device: "cpu" });
  });
});

function progress(file: string, loaded: number, total: number | null): LoadProgress {
  return { file, loaded, total, cached: false };
}

describe("downloadVoiceModel", () => {
  it("fails fast, before loading, when the browser keeps no site data", async () => {
    const load = vi.fn<VoiceModelLoader>();

    await expect(
      downloadVoiceModel(vi.fn(), undefined, { caches: undefined, load }),
    ).rejects.toThrow(VOICE_NOT_CACHED_MESSAGE);
    expect(load).not.toHaveBeenCalled();
  });

  it("fails fast, before loading, when storage blocks every read", async () => {
    const load = vi.fn<VoiceModelLoader>();
    const caches = fakeStorage(fakeCache({}), {
      keys: async () => {
        throw new DOMException("Blocked", "SecurityError");
      },
    });

    await expect(downloadVoiceModel(vi.fn(), undefined, { caches, load })).rejects.toThrow(
      VOICE_NOT_CACHED_MESSAGE,
    );
    expect(load).not.toHaveBeenCalled();
  });

  it("reports progress, then disposes the worker", async () => {
    const dispose = vi.fn();
    const events = [
      progress("weights", 0, 1000),
      progress("weights", 500, 1000),
      progress("weights", 1000, 1000),
    ];
    const load: VoiceModelLoader = vi.fn(async (options) => {
      for (const event of events) options.onProgress?.(event);
      return { dispose };
    });
    const seen: number[] = [];

    await downloadVoiceModel((fraction) => seen.push(fraction), undefined, {
      load,
      isReady: async () => true,
    });

    expect(seen).toEqual([0, 0.5, 0.99, 1]);
    expect(dispose).toHaveBeenCalledOnce();
    expect(load).toHaveBeenCalledWith(expect.objectContaining({ lang: "en" }));
  });

  it("holds back 1 until a slow cache write lands", async () => {
    const load: VoiceModelLoader = async (options) => {
      options.onProgress?.(progress("weights", 0, 100));
      options.onProgress?.(progress("weights", 100, 100));
      return { dispose: vi.fn() };
    };
    let checks = 0;
    const isReady = vi.fn(async () => {
      checks += 1;
      return checks >= 3;
    });
    const seen: number[] = [];

    await downloadVoiceModel((fraction) => seen.push(fraction), undefined, {
      load,
      isReady,
      readyPollMs: 1,
      readyTimeoutMs: 1000,
    });

    expect(seen).toEqual([0, 0.99, 1]);
    expect(isReady).toHaveBeenCalledTimes(3);
  });

  it("rejects when the browser never keeps the model, such as a full disk", async () => {
    const seen: number[] = [];

    await expect(
      downloadVoiceModel((fraction) => seen.push(fraction), undefined, {
        load: async () => ({ dispose: vi.fn() }),
        isReady: async () => false,
        readyPollMs: 1,
        readyTimeoutMs: 20,
      }),
    ).rejects.toThrow(/couldn't be saved/);
    expect(seen).not.toContain(1);
  });

  it("rejects with the abort reason while waiting for the cache", async () => {
    const controller = new AbortController();
    const reason = new Error("stopped");
    const download = downloadVoiceModel(vi.fn(), controller.signal, {
      load: async () => ({ dispose: vi.fn() }),
      isReady: async () => false,
      readyPollMs: 1000,
      readyTimeoutMs: 10_000,
    });
    setTimeout(() => controller.abort(reason), 1);

    await expect(download).rejects.toBe(reason);
  });

  it("stays at 0 then jumps when the weights length is unknown", async () => {
    const load: VoiceModelLoader = async (options) => {
      options.onProgress?.(progress("weights", 0, null));
      options.onProgress?.(progress("weights", 40_000, null));
      return { dispose: vi.fn() };
    };
    const seen: number[] = [];

    await downloadVoiceModel((fraction) => seen.push(fraction), undefined, {
      load,
      isReady: async () => true,
    });

    expect(seen).toEqual([1]);
  });

  it("propagates a load error", async () => {
    const failure = new Error("Hugging Face is down");
    const load: VoiceModelLoader = async () => {
      throw failure;
    };

    await expect(
      downloadVoiceModel(vi.fn(), undefined, { caches: fakeStorage(fakeCache({})), load }),
    ).rejects.toBe(failure);
  });

  it("does not load when the signal is already aborted", async () => {
    const controller = new AbortController();
    const reason = new Error("stopped");
    controller.abort(reason);
    const load = vi.fn<VoiceModelLoader>();

    await expect(downloadVoiceModel(vi.fn(), controller.signal, { load })).rejects.toBe(reason);
    expect(load).not.toHaveBeenCalled();
  });

  it("rejects at once on abort and disposes a late worker", async () => {
    const controller = new AbortController();
    const reason = new Error("stopped");
    const dispose = vi.fn();
    let release: (() => void) | undefined;
    const load = vi.fn<VoiceModelLoader>(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ dispose });
        }),
    );

    const download = downloadVoiceModel(vi.fn(), controller.signal, {
      caches: fakeStorage(fakeCache({})),
      load,
    });
    controller.abort(reason);
    await expect(download).rejects.toBe(reason);

    release?.();
    await vi.waitFor(() => expect(dispose).toHaveBeenCalledOnce());
  });

  it("is what the adapter's download() calls", async () => {
    const load = vi.fn<VoiceModelLoader>(async () => ({ dispose: vi.fn() }));
    const adapter = createVoiceModelAdapter({ load, isReady: async () => true });
    await adapter.download(vi.fn());
    expect(load).toHaveBeenCalledOnce();
  });
});
