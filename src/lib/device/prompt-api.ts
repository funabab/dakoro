import type { PromptApiStatus } from "~/app/onboarding/steps";
import { abortReason, throwIfAborted } from "./abort";
import { createProgressReporter } from "./progress";

/**
 * Chrome's Prompt API, used on the device only for the onboarding checks
 * (availability and the model download). Inference always goes through
 * Firebase AI Logic in `ONLY_ON_DEVICE` mode (TECH-STACK 7.1), so nothing here
 * may prompt the model.
 *
 * `availability()` answers for the exact session options it is given, so the
 * availability check, the download and the app's real Nano calls must all pass
 * this same object (TECH-STACK 7.1: text and image input, English).
 */
export const NANO_CREATE_OPTIONS = {
  expectedInputs: [{ type: "text", languages: ["en"] }, { type: "image" }],
  expectedOutputs: [{ type: "text", languages: ["en"] }],
} as const;

/** The values Chrome's `LanguageModel.availability()` resolves with. */
export type NanoAvailability = "unavailable" | "downloadable" | "downloading" | "available";

export interface NanoDownloadMonitor {
  addEventListener(
    type: "downloadprogress",
    listener: (event: { readonly loaded: number }) => void,
  ): void;
}

export interface NanoCreateOptions {
  readonly expectedInputs?: readonly {
    readonly type: "text" | "image" | "audio";
    readonly languages?: readonly string[];
  }[];
  readonly expectedOutputs?: readonly {
    readonly type: "text" | "image" | "audio";
    readonly languages?: readonly string[];
  }[];
  readonly monitor?: (monitor: NanoDownloadMonitor) => void;
  readonly signal?: AbortSignal;
}

export interface NanoSession {
  destroy(): void;
}

export interface NanoLanguageModel {
  availability(options?: NanoCreateOptions): Promise<NanoAvailability>;
  create(options?: NanoCreateOptions): Promise<NanoSession>;
}

/** The globals the check reads; injectable so tests and the fakes work offline. */
export interface PromptApiEnvironment {
  LanguageModel?: NanoLanguageModel;
}

/** Both answers from one `availability()` read, so they can't disagree. */
export interface PromptApiCheck {
  readonly status: PromptApiStatus;
  /** Whether Chrome reports the Nano weights as `downloadable` or `downloading`. */
  readonly needsDownload: boolean;
}

export interface PromptApiAdapter {
  /**
   * Whether this device can run Gemini Nano at all (`unsupported` without the
   * Prompt API, `cannot-run` when Chrome reports `unavailable`, otherwise `ok`)
   * and whether the weights still need downloading.
   *
   * `ok` also covers a model that is not downloaded yet, so the download is a
   * separate onboarding step: `missingSteps()` adds `nano-download` when
   * `needsDownload` is true.
   */
  check(): Promise<PromptApiCheck>;
  /**
   * Download (or join an already running download of) the Nano weights.
   * `onProgress` gets 0–1; a click's user activation must still be live when
   * this is called (TECH-STACK 14).
   */
  download(onProgress: (fraction: number) => void, signal?: AbortSignal): Promise<void>;
}

function languageModelFrom(environment: PromptApiEnvironment): NanoLanguageModel | undefined {
  if (!("LanguageModel" in environment)) return undefined;
  const languageModel = environment.LanguageModel;
  return typeof languageModel?.availability === "function" ? languageModel : undefined;
}

function statusFor(availability: NanoAvailability): PromptApiStatus {
  switch (availability) {
    case "available":
    case "downloadable":
    case "downloading":
      return { kind: "ok" };
    default:
      // Chrome's `unavailable` covers an unsupported device or unsupported
      // session options. It carries no reason of its own.
      return { kind: "cannot-run", reasons: [] };
  }
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }
  return String(error);
}

function needsDownloadFor(availability: NanoAvailability): boolean {
  return availability === "downloadable" || availability === "downloading";
}

async function readCheck(environment: PromptApiEnvironment): Promise<PromptApiCheck> {
  const languageModel = languageModelFrom(environment);
  if (!languageModel) return { status: { kind: "unsupported" }, needsDownload: false };

  try {
    const availability = await languageModel.availability(NANO_CREATE_OPTIONS);
    return { status: statusFor(availability), needsDownload: needsDownloadFor(availability) };
  } catch (error) {
    // A normal "unavailable" has no reason (only chrome://on-device-internals
    // shows one). A rejected call is the one case where Chrome does name
    // something, such as a Permissions-Policy `NotAllowedError`.
    return { status: { kind: "cannot-run", reasons: [errorMessage(error)] }, needsDownload: false };
  }
}

/**
 * The device check for step 1 of onboarding (PRD 9.1): is the Prompt API here,
 * and can this device run Gemini Nano? It never triggers a download: Chrome's
 * `availability()` is documented not to.
 */
export async function promptApiStatus(
  environment: PromptApiEnvironment = globalThis as PromptApiEnvironment,
): Promise<PromptApiStatus> {
  return (await readCheck(environment)).status;
}

/**
 * Both answers from a single `availability()` read, for the gate: two reads
 * could otherwise disagree, for example `downloading` becoming `available`
 * between them, and the second is an extra round-trip on every app open.
 */
export function checkPromptApi(
  environment: PromptApiEnvironment = globalThis as PromptApiEnvironment,
): Promise<PromptApiCheck> {
  return readCheck(environment);
}

/** Whether step 2 has work to do, from its own read. Prefer `checkPromptApi()` for both. */
export async function nanoNeedsDownload(
  environment: PromptApiEnvironment = globalThis as PromptApiEnvironment,
): Promise<boolean> {
  return (await readCheck(environment)).needsDownload;
}

/**
 * Download (or join) Chrome's Gemini Nano weights.
 *
 * Chrome requires user activation when this starts a download, so call it
 * straight from the click (TECH-STACK 14). This is the only place the Prompt
 * API creates a session, and the session is destroyed before resolving: the
 * app loads Nano for inference through Firebase AI Logic.
 *
 * After a reload, Chrome owns the download, and `create()` still needs user
 * activation while the state is `downloadable` or `downloading`, so there is
 * no automatic re-attach: the screen offers a "Continue download" button and
 * its click calls this again. The docs don't promise that a reload keeps the
 * download going; see TECH-STACK.
 */
export async function downloadNano(
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
  environment: PromptApiEnvironment = globalThis as PromptApiEnvironment,
): Promise<void> {
  throwIfAborted(signal);

  const languageModel = languageModelFrom(environment);
  if (!languageModel) {
    throw new Error("Chrome's Prompt API is not available, so Gemini Nano can't download.");
  }
  if (typeof languageModel.create !== "function") {
    throw new Error("Chrome's Prompt API can't create a session, so Gemini Nano can't download.");
  }

  const reporter = createProgressReporter(onProgress);
  let session: NanoSession | undefined;

  try {
    session = await languageModel.create({
      ...NANO_CREATE_OPTIONS,
      signal,
      monitor(monitor) {
        // Chrome's `loaded` is the 0–1 fraction of the download. Nothing
        // documents that an aborted create() stops these events, so ignore any
        // that arrive after the caller gave up.
        monitor.addEventListener("downloadprogress", (event) => {
          if (!signal?.aborted) reporter.report(event.loaded);
        });
      },
    });
    throwIfAborted(signal);
  } catch (error) {
    // Chrome may reject the create() promise with its own AbortError. Surface
    // the caller's reason consistently.
    if (signal?.aborted) throw abortReason(signal);
    throw error;
  } finally {
    session?.destroy();
  }

  reporter.finish();
}

/** The adapter shape `createDeviceChecks()` and the fakes share. */
export function createPromptApiAdapter(
  environment: PromptApiEnvironment = globalThis as PromptApiEnvironment,
): PromptApiAdapter {
  return {
    check: () => readCheck(environment),
    download: (onProgress, signal) => downloadNano(onProgress, signal, environment),
  };
}
