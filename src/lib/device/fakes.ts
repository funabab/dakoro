import type { OnboardingChecks, PromptApiStatus } from "~/app/onboarding/steps";
import { abortReason } from "./abort";
import { createDeviceChecks } from "./device-checks";
import { createProgressReporter } from "./progress";
import { PROMPT_API_MISSING_MESSAGE, type PromptApiAdapter } from "./prompt-api";
import {
  SPEECH_NOT_INSTALLABLE_MESSAGE,
  type SpeechAdapter,
  type SpeechCheck,
  type SpeechQuality,
  type SpeechStatus,
} from "./speech";
import { VOICE_NOT_CACHED_MESSAGE, type VoiceModelAdapter } from "./voice";

/**
 * Deterministic stand-ins for the device adapters. They are exported from the
 * app (not a test file) so screens, the design system showcase and Playwright
 * can run the onboarding flow without Nano, Phonon or a speech pack.
 */
export interface FakeDownloadScript {
  /** Fractions emitted in order. Default [0.25, 0.5, 0.75, 1]. */
  readonly steps?: readonly number[];
  /** Throw "fake download failed" after this many steps. */
  readonly errorAfter?: number;
  /** Wait this many milliseconds before each step. Default 0. */
  readonly stepMs?: number;
}

const DEFAULT_STEPS = [0.25, 0.5, 0.75, 1] as const;
const DEFAULT_STEP_MS = 0;

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

/** Play a download script against a progress callback, respecting an abort signal. */
export async function runFakeDownload(
  script: FakeDownloadScript = {},
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<void> {
  if (signal?.aborted) throw abortReason(signal);

  const steps = script.steps ?? DEFAULT_STEPS;
  for (let index = 0; index < steps.length; index++) {
    if (script.errorAfter === index) throw new Error("fake download failed");
    await sleep(script.stepMs ?? DEFAULT_STEP_MS);
    if (signal?.aborted) throw abortReason(signal);
    const step = steps[index];
    if (step !== undefined) onProgress(step);
  }

  if (script.errorAfter === steps.length) throw new Error("fake download failed");
  if (signal?.aborted) throw abortReason(signal);
}

/** The same 0–1, never-backwards contract the real downloads give the screens. */
async function fakeDownload(
  script: FakeDownloadScript | undefined,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<void> {
  const reporter = createProgressReporter(onProgress);
  await runFakeDownload(script, (fraction) => reporter.report(fraction), signal);
  reporter.finish();
}

export interface FakePromptApiOptions {
  readonly status?: PromptApiStatus;
  readonly needsDownload?: boolean;
  readonly download?: FakeDownloadScript | Error;
}

export interface FakePromptApi extends PromptApiAdapter {
  /** How many times the screens asked to download Nano. */
  readonly downloads: number;
}

export function createFakePromptApi(options: FakePromptApiOptions = {}): FakePromptApi {
  let downloads = 0;

  return {
    async check() {
      return {
        status: options.status ?? { kind: "ok" },
        needsDownload: options.needsDownload ?? false,
      };
    },
    async download(onProgress, signal) {
      // Without the Prompt API the real adapter rejects at once; the fake must
      // not let screens take a path a real browser cannot.
      if ((options.status ?? { kind: "ok" }).kind === "unsupported") {
        throw new Error(PROMPT_API_MISSING_MESSAGE);
      }
      downloads += 1;
      if (options.download instanceof Error) throw options.download;
      await fakeDownload(options.download, onProgress, signal);
    },
    get downloads() {
      return downloads;
    },
  };
}

export interface FakeVoiceModelOptions {
  readonly ready?: boolean;
  /**
   * Whether the browser keeps site data. Default true. False makes the
   * download fail fast with the real adapter's "isn't keeping site data"
   * message, and needs no cache fixture.
   */
  readonly canSave?: boolean;
  readonly download?: FakeDownloadScript | Error;
}

export interface FakeVoiceModel extends VoiceModelAdapter {
  readonly downloads: number;
}

export function createFakeVoiceModel(options: FakeVoiceModelOptions = {}): FakeVoiceModel {
  let downloads = 0;

  return {
    isReady: async () => options.ready ?? true,
    async download(onProgress, signal) {
      if (options.canSave === false) throw new Error(VOICE_NOT_CACHED_MESSAGE);
      downloads += 1;
      if (options.download instanceof Error) throw options.download;
      await fakeDownload(options.download, onProgress, signal);
    },
    get downloads() {
      return downloads;
    },
  };
}

export interface FakeSpeechOptions {
  readonly status?: SpeechStatus;
  /** The quality the check settles on. Default `command`, the spec's default. */
  readonly quality?: SpeechQuality;
  readonly installResult?: boolean;
  readonly installError?: Error;
}

export interface FakeSpeech extends SpeechAdapter {
  readonly installs: number;
}

export function createFakeSpeech(options: FakeSpeechOptions = {}): FakeSpeech {
  let installs = 0;
  let quality: SpeechQuality | undefined;
  const status = options.status ?? "ready";
  const probedQuality = options.quality ?? "command";

  function check(): Promise<SpeechCheck> {
    quality = status === "unsupported" ? undefined : probedQuality;
    return Promise.resolve(quality ? { status, quality } : { status });
  }

  return {
    check,
    quality: () => quality,
    async install() {
      // Match the real adapter: a click may install before any check, and a
      // device without a pack has nothing to install.
      if (!quality) await check();
      if (!quality) throw new Error(SPEECH_NOT_INSTALLABLE_MESSAGE);
      installs += 1;
      if (options.installError) throw options.installError;
      return options.installResult ?? true;
    },
    get installs() {
      return installs;
    },
  };
}

export interface FakeDeviceChecksOptions {
  readonly promptApi?: FakePromptApiOptions;
  readonly voiceModel?: FakeVoiceModelOptions;
  readonly speech?: FakeSpeechOptions;
}

export interface FakeDeviceChecks extends OnboardingChecks {
  readonly promptApiAdapter: FakePromptApi;
  readonly voiceModelAdapter: FakeVoiceModel;
  readonly speechAdapter: FakeSpeech;
}

/** The combined checks, with the underlying fakes exposed for the screens. */
export function createFakeDeviceChecks(options: FakeDeviceChecksOptions = {}): FakeDeviceChecks {
  const promptApiAdapter = createFakePromptApi(options.promptApi);
  const voiceModelAdapter = createFakeVoiceModel(options.voiceModel);
  const speechAdapter = createFakeSpeech(options.speech);

  return {
    ...createDeviceChecks({
      promptApi: promptApiAdapter,
      voiceModel: voiceModelAdapter,
      speech: speechAdapter,
    }),
    promptApiAdapter,
    voiceModelAdapter,
    speechAdapter,
  };
}

/**
 * Ready-made situations for the screens' demo toggle and Playwright. They
 * cover the cases PRD 9.1 names and the progress shapes the bars must survive.
 */
export const fakeDeviceScenarios = {
  everythingReady: {},
  unsupported: {
    promptApi: { status: { kind: "unsupported" } },
  },
  cannotRun: {
    promptApi: { status: { kind: "cannot-run", reasons: [] } },
  },
  needsDownload: {
    promptApi: { needsDownload: true },
  },
  slowDownloads: {
    promptApi: { needsDownload: true, download: { stepMs: 250 } },
    voiceModel: { ready: false, download: { stepMs: 250 } },
    speech: { status: "missing" },
  },
  stalledAtZero: {
    promptApi: {
      needsDownload: true,
      download: { steps: [0, 0, 0, 0, 0.9, 1], stepMs: 300 },
    },
    voiceModel: {
      ready: false,
      download: { steps: [0, 0, 0, 0, 0.8, 1], stepMs: 300 },
    },
    speech: { status: "missing" },
  },
  errorMidDownload: {
    promptApi: {
      needsDownload: true,
      download: { steps: [0.2, 0.4], errorAfter: 2 },
    },
    voiceModel: {
      ready: false,
      download: { steps: [0.3, 0.6], errorAfter: 2 },
    },
    speech: { status: "missing", installError: new Error("fake install failed") },
  },
} satisfies Record<string, FakeDeviceChecksOptions>;
