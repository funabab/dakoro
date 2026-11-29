import { DEFAULT_MODEL, type LoadProgress, PhononTTS } from "phonon-tts";
import { abortReason, throwIfAborted } from "./abort";
import { createFileProgressReporter } from "./progress";
import { VOICE_LOAD_OPTIONS } from "./voice-options";

export { VOICE_LOAD_OPTIONS } from "./voice-options";

const HUB = "https://huggingface.co";
/**
 * phonon-tts's own cache, exact: `CACHE_NAME` in its `fetch.js`. The package
 * bumps it to orphan everything an older version cached, and does not export
 * it, so `voice.test.ts` asserts this constant against the installed file. If
 * that test fails after an upgrade, read the new name and update this line; do
 * not accept a prefix, or an orphaned cache would count as ready.
 */
export const VOICE_CACHE_NAME = "phonon-tts-v1";
const WEIGHT_FILES = ["model.q8.gguf", "model.safetensors"] as const;
const VOICE_DIRS = ["voices", "embeddings"] as const;
const DEFAULT_VOICE_FILE = "default-voice.safetensors";

/**
 * The single-thread build, on the CPU (PRD 9.1 and TECH-STACK 7): no
 * cross-origin isolation headers are needed for Buddy's voice. The same options
 * must be used when the app loads the voice for speaking. They live in
 * `voice-options.ts` so the session voice does not import this downloader.
 */

/** The Cache API surface the check reads. Injectable for tests and fakes. */
export interface CacheResponse {
  json(): Promise<unknown>;
}

export interface CacheLike {
  match(request: string): Promise<CacheResponse | undefined>;
  keys(): Promise<readonly { readonly url: string }[]>;
}

export interface CacheStorageLike {
  keys(): Promise<readonly string[]>;
  open(name: string): Promise<CacheLike>;
}

export interface VoiceModelLoaderOptions {
  readonly lang: "en";
  readonly onProgress?: (progress: LoadProgress) => void;
}

export type VoiceModelLoader = (options: VoiceModelLoaderOptions) => Promise<{ dispose(): void }>;

export interface VoiceModelAdapter {
  /** Whether the default Phonon checkpoint is fully in the Cache API. */
  isReady(): Promise<boolean>;
  /** Download the checkpoint. The SDK keeps it cached; the worker is freed again afterwards. */
  download(onProgress: (fraction: number) => void, signal?: AbortSignal): Promise<void>;
}

export interface VoiceModelEnvironment {
  caches?: CacheStorageLike;
  load?: VoiceModelLoader;
  /**
   * How the download waits for phonon-tts's cache write. Defaults to
   * `isVoiceModelReady()`; injectable so tests can pace the write themselves.
   */
  isReady?: () => Promise<boolean>;
  /** Milliseconds between readiness checks. Default 250. */
  readyPollMs?: number;
  /** Milliseconds to wait for the cache write before failing. Default 15000. */
  readyTimeoutMs?: number;
}

const READY_POLL_MS = 250;
const READY_TIMEOUT_MS = 15_000;

/** The download's bytes arrived but the browser did not keep them. */
export const VOICE_SAVE_FAILED_MESSAGE =
  "The voice model downloaded but couldn't be saved (storage may be full). Try again.";

/** The browser keeps no site data, so the downloaded checkpoint could never be saved. */
export const VOICE_NOT_CACHED_MESSAGE =
  "This browser isn't keeping site data, so Buddy's voice can't be saved. Allow site data for this page, then try again.";

interface HubModel {
  readonly repo: string;
  readonly revision: string;
}

interface HubInfo {
  readonly sha: string;
  readonly files: ReadonlySet<string>;
}

function parseHubModel(source: string): HubModel | undefined {
  const match = /^hf:\/\/([\w.-]+\/[\w.-]+)(?:@(\S+))?$/.exec(source);
  if (!match) return undefined;
  return { repo: match[1] ?? "", revision: match[2] ?? "main" };
}

function hubApiUrl(model: HubModel): string {
  return `${HUB}/api/models/${model.repo}/revision/${encodeURIComponent(model.revision)}`;
}

function hubFileUrl(model: HubModel, sha: string, file: string): string {
  const path = file.split("/").map(encodeURIComponent).join("/");
  return `${HUB}/${model.repo}/resolve/${sha}/${path}`;
}

function readHubInfo(value: unknown): HubInfo | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  if (!("sha" in value) || typeof value.sha !== "string") return undefined;
  if (!("siblings" in value) || !Array.isArray(value.siblings)) return undefined;

  const files = new Set<string>();
  for (const sibling of value.siblings) {
    if (typeof sibling !== "object" || sibling === null) return undefined;
    if (!("rfilename" in sibling) || typeof sibling.rfilename !== "string") return undefined;
    files.add(sibling.rfilename);
  }
  return { sha: value.sha, files };
}

/** The files `PhononTTS.load` preloads for the default checkpoint, or undefined if the repo lacks them. */
function requiredFiles(info: HubInfo): string[] | undefined {
  if (!info.files.has("config.json") || !info.files.has("tokenizer.json")) return undefined;
  const weights = WEIGHT_FILES.find((file) => info.files.has(file));
  if (!weights) return undefined;

  const voices = new Map<string, string>();
  for (const directory of VOICE_DIRS) {
    for (const file of info.files) {
      if (!file.startsWith(`${directory}/`) || !file.endsWith(".safetensors")) continue;
      const name = file.slice(directory.length + 1, -".safetensors".length);
      if (name && !name.includes("/") && !voices.has(name)) voices.set(name, file);
    }
  }
  if (!voices.has("default") && info.files.has(DEFAULT_VOICE_FILE)) {
    voices.set("default", DEFAULT_VOICE_FILE);
  }

  const defaultVoice = voices.has("default") ? "default" : [...voices.keys()].sort()[0];
  const voiceFile = defaultVoice ? voices.get(defaultVoice) : undefined;
  if (!voiceFile) return undefined;

  return ["config.json", "tokenizer.json", weights, voiceFile];
}

async function allCached(cache: CacheLike, urls: readonly string[]): Promise<boolean> {
  for (const url of urls) {
    if (!(await cache.match(url))) return false;
  }
  return true;
}

async function hubFilesCached(cache: CacheLike, model: HubModel): Promise<boolean> {
  const response = await cache.match(hubApiUrl(model));
  if (!response) return false;

  let value: unknown;
  try {
    value = await response.json();
  } catch {
    return false;
  }
  const info = readHubInfo(value);
  if (!info) return false;

  const files = requiredFiles(info);
  if (!files) return false;
  return allCached(
    cache,
    files.map((file) => hubFileUrl(model, info.sha, file)),
  );
}

/**
 * A fallback for when the Hub's cached answer was evicted but the files are
 * still in the cache. `DEFAULT_MODEL` is pinned to a commit, so the revision is
 * also the path segment the package cached the files under.
 */
async function pinnedFilesCached(cache: CacheLike, model: HubModel): Promise<boolean> {
  const prefix = `${HUB}/${model.repo}/resolve/${model.revision}/`;
  const files = new Set<string>();
  for (const request of await cache.keys()) {
    if (!request.url.startsWith(prefix)) continue;
    try {
      files.add(decodeURIComponent(request.url.slice(prefix.length)));
    } catch {
      // A malformed cached URL can't be one of the checkpoint's files.
    }
  }

  if (!files.has("config.json") || !files.has("tokenizer.json")) return false;
  if (!WEIGHT_FILES.some((file) => files.has(file))) return false;
  // Only the voice phonon-tts calls `default` is preloaded by `load()`, in its
  // own order: `voices/default`, `embeddings/default`, then
  // `default-voice.safetensors`. A repo whose default is a named voice (Freya,
  // say) cannot be recognised without the Hub's file list, so this fallback
  // says not ready: one Hub request is cheaper than skipping the step while
  // `load()` fetches the voice mid-session.
  return (
    files.has("voices/default.safetensors") ||
    files.has("embeddings/default.safetensors") ||
    files.has(DEFAULT_VOICE_FILE)
  );
}

function cacheStorageFrom(environment: VoiceModelEnvironment): CacheStorageLike | undefined {
  if ("caches" in environment) return environment.caches;
  return (globalThis as { caches?: CacheStorageLike }).caches;
}

/**
 * Detect a fully cached Phonon checkpoint without loading the model or
 * downloading anything (PRD 9.1: the voice step must reappear when the browser
 * clears the model). The package keeps its files in the Cache API, so the check
 * reads the same store. A cache-less context (plain http) can never be ready.
 */
export async function isVoiceModelReady(
  environment: VoiceModelEnvironment = globalThis as VoiceModelEnvironment,
): Promise<boolean> {
  const storage = cacheStorageFrom(environment);
  const model = parseHubModel(DEFAULT_MODEL);
  if (!storage || !model) return false;

  try {
    const names = await storage.keys();
    if (!names.includes(VOICE_CACHE_NAME)) return false;
    const cache = await storage.open(VOICE_CACHE_NAME);
    if (await hubFilesCached(cache, model)) return true;
    return await pinnedFilesCached(cache, model);
  } catch {
    // Storage blocked, quota errors or a cache that disappeared. The download
    // step will surface a real failure if there is one.
    return false;
  }
}

const defaultVoiceModelLoader: VoiceModelLoader = (options) =>
  PhononTTS.load({ ...VOICE_LOAD_OPTIONS, onProgress: options.onProgress });

/**
 * Load the Phonon checkpoint, which downloads and caches it, then dispose the
 * worker again: the app loads the voice when it needs to speak (PRD 9.10).
 *
 * phonon-tts has no abort signal. Aborting rejects this promise at once and
 * disposes the worker if the load finishes later, but the worker's fetch may
 * keep running, so the browser can still finish caching the model.
 *
 * The package stores the downloaded bytes from the page with a fire-and-forget
 * `storeBytes()` that only warns on a quota error (`index.js`, `fetch.js`), so
 * `load()` resolving means the bytes arrived, not that the cache has them.
 * Progress reaches 1 only after `isVoiceModelReady()` confirms the write;
 * otherwise the promise rejects once the deadline passes.
 */
export async function downloadVoiceModel(
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
  environment: VoiceModelEnvironment = globalThis as VoiceModelEnvironment,
): Promise<void> {
  throwIfAborted(signal);

  // phonon-tts keeps the checkpoint in the Cache API. Without it the save
  // check below can never pass, so stop before fetching about 66 MB and
  // failing the wait with a misleading "storage may be full". A storage that
  // exists but blocks every call (blocked site data throws from `keys()`) is
  // the same dead end. An injected `isReady` replaces that check and owns how
  // the save is verified.
  if (!environment.isReady) {
    const storage = cacheStorageFrom(environment);
    if (!storage) throw new Error(VOICE_NOT_CACHED_MESSAGE);
    try {
      await storage.keys();
    } catch {
      throw new Error(VOICE_NOT_CACHED_MESSAGE);
    }
  }

  const load = environment.load ?? defaultVoiceModelLoader;
  const isReady = environment.isReady ?? (() => isVoiceModelReady(environment));
  const reporter = createFileProgressReporter(onProgress);
  const loading = load({
    lang: "en",
    onProgress: (progress) => {
      if (!signal?.aborted) reporter.update(progress);
    },
  });

  const tts = await loadWithAbort(loading, signal);
  tts.dispose();

  const ready = await waitForCachedVoice(
    isReady,
    {
      pollMs: environment.readyPollMs ?? READY_POLL_MS,
      timeoutMs: environment.readyTimeoutMs ?? READY_TIMEOUT_MS,
    },
    signal,
  );
  if (!ready) throw new Error(VOICE_SAVE_FAILED_MESSAGE);

  reporter.finish();
}

async function waitForCachedVoice(
  isReady: () => Promise<boolean>,
  options: { pollMs: number; timeoutMs: number },
  signal?: AbortSignal,
): Promise<boolean> {
  const deadline = Date.now() + options.timeoutMs;

  for (;;) {
    throwIfAborted(signal);

    let ready = false;
    try {
      ready = await isReady();
    } catch {
      // Blocked storage leaves the voice missing; keep waiting for the same
      // deadline rather than failing with an unrelated error.
    }
    if (ready) return true;

    const remaining = deadline - Date.now();
    if (remaining <= 0) return false;
    await wait(Math.min(options.pollMs, remaining), signal);
  }
}

function wait(milliseconds: number, signal?: AbortSignal): Promise<void> {
  if (!signal) {
    return new Promise((resolve) => {
      setTimeout(resolve, milliseconds);
    });
  }
  throwIfAborted(signal);

  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortReason(signal));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, milliseconds);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function loadWithAbort(
  loading: Promise<{ dispose(): void }>,
  signal?: AbortSignal,
): Promise<{ dispose(): void }> {
  if (!signal) return loading;
  if (signal.aborted) {
    loading.then(
      (tts) => tts.dispose(),
      () => undefined,
    );
    return Promise.reject(abortReason(signal));
  }

  return new Promise((resolve, reject) => {
    let aborted = false;
    const onAbort = () => {
      aborted = true;
      reject(abortReason(signal));
    };
    signal.addEventListener("abort", onAbort, { once: true });

    loading.then(
      (tts) => {
        signal.removeEventListener("abort", onAbort);
        if (aborted) {
          tts.dispose();
          return;
        }
        resolve(tts);
      },
      (error) => {
        signal.removeEventListener("abort", onAbort);
        if (!aborted) reject(error);
      },
    );
  });
}

/** The adapter shape `createDeviceChecks()` and the fakes share. */
export function createVoiceModelAdapter(
  environment: VoiceModelEnvironment = globalThis as VoiceModelEnvironment,
): VoiceModelAdapter {
  return {
    isReady: () => isVoiceModelReady(environment),
    download: (onProgress, signal) => downloadVoiceModel(onProgress, signal, environment),
  };
}
