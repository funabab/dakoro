import { describe, expect, it } from "vitest";
import {
  createFakePromptApi,
  createFakeSpeech,
  createFakeVoiceModel,
  type FakePromptApiOptions,
  type FakeSpeechOptions,
  type FakeVoiceModelOptions,
} from "#test/device-fakes";
import {
  createPromptApiAdapter,
  type NanoAvailability,
  type NanoCreateOptions,
  type NanoLanguageModel,
  type NanoSession,
  type PromptApiAdapter,
  type PromptApiEnvironment,
} from "./prompt-api";
import {
  createSpeechAdapter,
  type SpeechAdapter,
  type SpeechAvailability,
  type SpeechEnvironment,
  type SpeechQuality,
  type SpeechRecognitionOptions,
  type SpeechRecognitionStatic,
} from "./speech";
import {
  createVoiceModelAdapter,
  VOICE_CACHE_NAME,
  type VoiceModelAdapter,
  type VoiceModelEnvironment,
  type VoiceModelLoader,
} from "./voice";

/**
 * The real adapters and the fakes must follow the same rules. Screens and
 * Playwright run against the fakes, so a path the fake allows but the real
 * adapter rejects (or the other way round) would only fail on a real device.
 * Every scenario here runs the same script against the real adapter, with a
 * stubbed browser API, and against the fake, then asserts the same results.
 */

interface CallResult {
  readonly value?: unknown;
  readonly error?: { readonly name: string; readonly message: string };
}

/** The value, or the error's name and message, in a form both sides can equal. */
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
  /** The stubbed browser API the real adapter reads. */
  readonly environment: TEnvironment;
  /** The same situation expressed as fake options. */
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

function nanoLanguageModel(
  availability: NanoAvailability | Error,
  download: { readonly fractions?: readonly number[]; readonly failure?: Error } = {},
): NanoLanguageModel {
  let current = availability;

  return {
    async availability() {
      if (typeof current !== "string") throw current;
      return current;
    },
    async create(options?: NanoCreateOptions): Promise<NanoSession> {
      const fractions = download.fractions ?? [];
      if (fractions.length > 0) {
        options?.monitor?.({
          addEventListener: (_type, listener) => {
            for (const fraction of fractions) listener({ loaded: fraction });
          },
        });
      }
      if (download.failure) throw download.failure;
      // A successful create downloads the weights, as Chrome's does.
      if (current === "downloadable" || current === "downloading") current = "available";
      return { destroy: () => undefined };
    },
  };
}

function nanoDownload(adapter: PromptApiAdapter): Promise<CallResult> {
  return outcome(() => adapter.download(() => undefined));
}

const promptApiScenarios: readonly ParityScenario<
  PromptApiAdapter,
  PromptApiEnvironment,
  FakePromptApiOptions
>[] = [
  {
    name: "is unsupported and cannot download without the Prompt API",
    environment: {},
    fake: { status: { kind: "unsupported" } },
    run: async (adapter) => ({
      check: await adapter.check(),
      download: await nanoDownload(adapter),
    }),
  },
  {
    name: "is ready when Chrome has the model",
    environment: { LanguageModel: nanoLanguageModel("available") },
    fake: {},
    run: (adapter) => adapter.check(),
  },
  {
    name: "needs a download when Chrome has no weights yet",
    environment: { LanguageModel: nanoLanguageModel("downloadable") },
    fake: { needsDownload: true },
    run: (adapter) => adapter.check(),
  },
  {
    name: "stops needing the download once it succeeds",
    environment: { LanguageModel: nanoLanguageModel("downloadable") },
    fake: { needsDownload: true },
    run: async (adapter) => {
      const before = await adapter.check();
      await adapter.download(() => undefined);
      return { before, after: await adapter.check() };
    },
  },
  {
    name: "names the reason when availability() rejects",
    environment: {
      LanguageModel: nanoLanguageModel(new DOMException("Blocked by policy", "NotAllowedError")),
    },
    fake: { status: { kind: "cannot-run", reasons: ["Blocked by policy"] } },
    run: (adapter) => adapter.check(),
  },
  {
    name: "never needs a download when the model cannot run",
    environment: { LanguageModel: nanoLanguageModel("unavailable") },
    fake: { status: { kind: "cannot-run", reasons: [] }, needsDownload: true },
    run: (adapter) => adapter.check(),
  },
  {
    name: "surfaces an abort before the missing Prompt API",
    environment: {},
    fake: { status: { kind: "unsupported" } },
    run: async (adapter) => {
      const controller = new AbortController();
      controller.abort(new Error("stopped"));
      return outcome(() => adapter.download(() => undefined, controller.signal));
    },
  },
  {
    name: "reports the same download progress",
    environment: {
      LanguageModel: nanoLanguageModel("downloadable", { fractions: [0, 0.25, 0.5, 0.75, 1] }),
    },
    fake: { needsDownload: true, download: { steps: [0, 0.25, 0.5, 0.75, 1] } },
    run: async (adapter) => {
      const seen: number[] = [];
      const download = await outcome(() => adapter.download((fraction) => seen.push(fraction)));
      return { download, seen };
    },
  },
  {
    name: "surfaces the same download failure",
    environment: {
      LanguageModel: nanoLanguageModel("downloadable", { failure: new Error("disk full") }),
    },
    fake: { needsDownload: true, download: new Error("disk full") },
    run: nanoDownload,
  },
  {
    name: "stops the same way when the download is aborted",
    environment: {
      LanguageModel: nanoLanguageModel("downloadable", { fractions: [0.25, 0.5, 0.75, 1] }),
    },
    fake: { needsDownload: true, download: { steps: [0.25, 0.5, 0.75, 1] } },
    run: async (adapter) => {
      const controller = new AbortController();
      const reason = new Error("stopped");
      const seen: number[] = [];
      const download = await outcome(() =>
        adapter.download((fraction) => {
          seen.push(fraction);
          if (fraction === 0.5) controller.abort(reason);
        }, controller.signal),
      );
      return { download, seen };
    },
  },
  {
    name: "does not start when the download is already aborted",
    environment: { LanguageModel: nanoLanguageModel("downloadable") },
    fake: { needsDownload: true },
    run: async (adapter) => {
      const controller = new AbortController();
      controller.abort(new Error("stopped"));
      const seen: number[] = [];
      const download = await outcome(() =>
        adapter.download((fraction) => seen.push(fraction), controller.signal),
      );
      return { download, seen };
    },
  },
];

// Pinned by phonon-tts 0.7.1; the readiness check reads this commit's URLs.
const SHA = "92741c5b07d085ff840e26fea8ce43110b87852f";
const HUB_API = `https://huggingface.co/api/models/gradium/phonon-31m-en/revision/${SHA}`;
const fileUrl = (name: string) =>
  `https://huggingface.co/gradium/phonon-31m-en/resolve/${SHA}/${name}`;

const cachedVoiceFiles: Record<string, unknown> = {
  [HUB_API]: {
    sha: SHA,
    siblings: [
      { rfilename: "config.json" },
      { rfilename: "tokenizer.json" },
      { rfilename: "model.q8.gguf" },
      { rfilename: "default-voice.safetensors" },
    ],
  },
  [fileUrl("config.json")]: true,
  [fileUrl("tokenizer.json")]: true,
  [fileUrl("model.q8.gguf")]: true,
  [fileUrl("default-voice.safetensors")]: true,
};

function memoryStorage(entries: Record<string, unknown> = {}): VoiceModelEnvironment["caches"] {
  return {
    keys: async () => [VOICE_CACHE_NAME],
    open: async () => ({
      async match(request) {
        if (!(request in entries)) return undefined;
        const value = entries[request];
        return { json: async () => value };
      },
      async keys() {
        return Object.keys(entries).map((url) => ({ url }));
      },
    }),
  };
}

function voiceLoader(fractions: readonly number[], failure?: Error): VoiceModelLoader {
  return async (options) => {
    for (const fraction of fractions) {
      options.onProgress?.({
        file: "weights",
        loaded: fraction * 1000,
        total: 1000,
        cached: false,
      });
    }
    if (failure) throw failure;
    return { dispose: () => undefined };
  };
}

function voiceDownload(adapter: VoiceModelAdapter): Promise<unknown> {
  return outcome(async () => {
    const seen: number[] = [];
    const download = await outcome(() => adapter.download((fraction) => seen.push(fraction)));
    return { download, seen };
  });
}

const voiceScenarios: readonly ParityScenario<
  VoiceModelAdapter,
  VoiceModelEnvironment,
  FakeVoiceModelOptions
>[] = [
  {
    name: "reports a cached checkpoint as ready",
    environment: { caches: memoryStorage(cachedVoiceFiles) },
    fake: { ready: true },
    run: (adapter) => adapter.isReady(),
  },
  {
    name: "reports an empty cache as not ready",
    environment: { caches: memoryStorage() },
    fake: { ready: false },
    run: (adapter) => adapter.isReady(),
  },
  {
    name: "is not ready without the Cache API",
    environment: { caches: undefined },
    fake: { canSave: false },
    run: (adapter) => adapter.isReady(),
  },
  {
    name: "reports the same download progress",
    environment: {
      load: voiceLoader([0, 0.25, 0.5, 0.75, 1]),
      isReady: async () => true,
    },
    fake: { download: { steps: [0, 0.25, 0.5, 0.75, 1] } },
    run: voiceDownload,
  },
  {
    name: "surfaces the same download failure",
    environment: {
      load: voiceLoader([], new Error("Hugging Face is down")),
      isReady: async () => true,
    },
    fake: { download: new Error("Hugging Face is down") },
    run: voiceDownload,
  },
  {
    name: "fails fast when the browser keeps no site data",
    environment: { caches: undefined, load: voiceLoader([1]) },
    fake: { canSave: false },
    run: voiceDownload,
  },
  {
    name: "fails fast when storage blocks every read",
    environment: {
      caches: {
        keys: async () => {
          throw new DOMException("Blocked", "SecurityError");
        },
        open: async () => ({
          match: async () => undefined,
          keys: async () => [],
        }),
      },
      load: voiceLoader([1]),
    },
    fake: { canSave: false },
    run: voiceDownload,
  },
  {
    name: "becomes ready after a successful download",
    environment: (() => {
      const entries: Record<string, unknown> = {};
      return {
        caches: memoryStorage(entries),
        load: async () => {
          Object.assign(entries, cachedVoiceFiles);
          return { dispose: () => undefined };
        },
      };
    })(),
    fake: { ready: false },
    run: async (adapter) => {
      const before = await adapter.isReady();
      await adapter.download(() => undefined);
      return { before, after: await adapter.isReady() };
    },
  },
  {
    name: "surfaces an abort before the storage failure",
    environment: { caches: undefined, load: voiceLoader([1]) },
    fake: { canSave: false },
    run: async (adapter) => {
      const controller = new AbortController();
      controller.abort(new Error("stopped"));
      return outcome(() => adapter.download(() => undefined, controller.signal));
    },
  },
  {
    name: "does not start when the download is already aborted",
    environment: { load: voiceLoader([1]), isReady: async () => true },
    fake: {},
    run: async (adapter) => {
      const controller = new AbortController();
      controller.abort(new Error("stopped"));
      const seen: number[] = [];
      const download = await outcome(() =>
        adapter.download((fraction) => seen.push(fraction), controller.signal),
      );
      return { download, seen };
    },
  },
];

function speechRecognition(
  answers: Partial<Record<SpeechQuality, SpeechAvailability | Error>>,
  install: { readonly result?: boolean; readonly error?: Error } = {},
): SpeechRecognitionStatic {
  const current = { ...answers };

  return {
    async available(options: SpeechRecognitionOptions) {
      const answer = current[options.quality ?? "command"];
      if (answer === undefined) throw new Error(`Unexpected quality ${options.quality}`);
      if (typeof answer !== "string") throw answer;
      return answer;
    },
    async install(options: SpeechRecognitionOptions) {
      if (install.error) throw install.error;
      const result = install.result ?? true;
      // A successful install fills the requested pack and the simpler levels
      // below it in the quality order, but not a richer one. Chrome does not
      // document this; the rule keeps the stub from looking more capable than
      // the adapter, which is all a parity scenario can honestly model.
      if (result) {
        const requested = options.quality ?? "command";
        const richness = ["command", "dictation", "conversation"] as const;
        for (const quality of richness.slice(0, richness.indexOf(requested) + 1)) {
          const answer = current[quality];
          if (answer === "downloadable" || answer === "downloading") {
            current[quality] = "available";
          }
        }
      }
      return result;
    },
  };
}

function speechInstall(adapter: SpeechAdapter): Promise<unknown> {
  return outcome(async () => ({
    install: await outcome(() => adapter.install()),
    quality: adapter.quality(),
  }));
}

const speechScenarios: readonly ParityScenario<
  SpeechAdapter,
  SpeechEnvironment,
  FakeSpeechOptions
>[] = [
  {
    name: "is unsupported and cannot install without on-device recognition",
    environment: {},
    fake: { status: "unsupported" },
    run: async (adapter) => ({
      check: await adapter.check(),
      install: await speechInstall(adapter),
    }),
  },
  {
    name: "settles dictation when Chrome offers it",
    environment: { SpeechRecognition: speechRecognition({ dictation: "available" }) },
    fake: { status: "ready", quality: "dictation" },
    run: async (adapter) => {
      const check = await adapter.check();
      return { check, quality: adapter.quality(), install: await adapter.install() };
    },
  },
  {
    name: "keeps voice input on when a ready pack exists",
    environment: {
      SpeechRecognition: speechRecognition({ dictation: "downloadable", command: "available" }),
    },
    fake: { status: "ready", quality: "command" },
    run: async (adapter) => ({
      check: await adapter.check(),
      quality: adapter.quality(),
    }),
  },
  {
    name: "probes and installs when the click comes before any check",
    environment: {
      SpeechRecognition: speechRecognition({ dictation: "unavailable", command: "downloadable" }),
    },
    fake: { status: "missing", quality: "command" },
    run: speechInstall,
  },
  {
    name: "passes on Chrome refusing the install",
    environment: {
      SpeechRecognition: speechRecognition(
        { dictation: "unavailable", command: "downloadable" },
        { result: false },
      ),
    },
    fake: { status: "missing", installResult: false },
    run: async (adapter) => {
      await adapter.check();
      return adapter.install();
    },
  },
  {
    name: "is ready after a successful install",
    environment: {
      SpeechRecognition: speechRecognition({ dictation: "unavailable", command: "downloadable" }),
    },
    fake: { status: "missing", quality: "command" },
    run: async (adapter) => {
      const before = await adapter.check();
      const install = await adapter.install();
      return { before, install, after: await adapter.check(), quality: adapter.quality() };
    },
  },
  {
    name: "stays missing after Chrome refuses the install",
    environment: {
      SpeechRecognition: speechRecognition(
        { dictation: "unavailable", command: "downloadable" },
        { result: false },
      ),
    },
    fake: { status: "missing", quality: "command", installResult: false },
    run: async (adapter) => {
      const before = await adapter.check();
      const install = await adapter.install();
      return { before, install, after: await adapter.check() };
    },
  },
  {
    name: "surfaces the same install error",
    environment: {
      SpeechRecognition: speechRecognition(
        { dictation: "unavailable", command: "downloadable" },
        { error: new DOMException("Needs a click", "NotAllowedError") },
      ),
    },
    fake: {
      status: "missing",
      installError: new DOMException("Needs a click", "NotAllowedError"),
    },
    run: async (adapter) => {
      await adapter.check();
      return outcome(() => adapter.install());
    },
  },
  {
    name: "turns voice input off when availability() rejects",
    environment: {
      SpeechRecognition: speechRecognition({
        dictation: new DOMException("Blocked", "NotAllowedError"),
      }),
    },
    fake: { status: "unsupported" },
    run: async (adapter) => ({
      check: await adapter.check(),
      install: await speechInstall(adapter),
    }),
  },
];

describe("real adapters and fakes agree", () => {
  for (const scenario of promptApiScenarios) {
    it(`prompt API: ${scenario.name}`, () =>
      expectParity(scenario, createPromptApiAdapter, createFakePromptApi));
  }

  for (const scenario of voiceScenarios) {
    it(`voice: ${scenario.name}`, () =>
      expectParity(scenario, createVoiceModelAdapter, createFakeVoiceModel));
  }

  for (const scenario of speechScenarios) {
    it(`speech: ${scenario.name}`, () =>
      expectParity(scenario, createSpeechAdapter, createFakeSpeech));
  }
});
