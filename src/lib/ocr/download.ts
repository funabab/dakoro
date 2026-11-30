import { abortReason, throwIfAborted } from "~/lib/device/abort";
import { createProgressReporter } from "~/lib/device/progress";
import { OCR_ASSET_FILES, OCR_ASSETS_VERSION, type OcrAssetFile } from "./assets";
import type { OcrEngine } from "./engine";

/**
 * The text reader's download, for onboarding on a device without Gemini Nano
 * (PRD 9.1, TECH-STACK 7.4). Every file comes from Dakoro's own origin.
 *
 * The step fetches each file to the end, counting bytes for the progress
 * trail, which leaves them in the browser's HTTP cache (Hosting serves them
 * as immutable). It then starts the reader once, so the step only ends in
 * "done" on a device where the reader really runs, and records which set of
 * files this browser has. If the browser later drops the files, the reader
 * fetches them again on its own when a session needs it.
 */

/** Where this browser remembers the set of files it has downloaded. */
export const OCR_READY_KEY = "dakoro.text-reader";

/** The download was fine but the reader could not start on this device. */
export const OCR_START_FAILED_MESSAGE =
  "The text reader downloaded but couldn't start on this computer. Try again.";

export interface TextReaderAdapter {
  /** Whether this browser has downloaded the current set of files. */
  isReady(): Promise<boolean>;
  /** Downloads the files and starts the reader once. `onProgress` gets 0–1. */
  download(onProgress: (fraction: number) => void, signal?: AbortSignal): Promise<void>;
}

export interface TextReaderEnvironment {
  fetch?: typeof fetch;
  storage?: Pick<Storage, "getItem" | "setItem"> | null;
  files?: readonly OcrAssetFile[];
  /** Starts the reader to prove it runs here; defaults to the app's own. */
  engine?: () => Pick<OcrEngine, "load" | "unload"> | Promise<Pick<OcrEngine, "load" | "unload">>;
}

function storageFrom(
  environment: TextReaderEnvironment,
): Pick<Storage, "getItem" | "setItem"> | null {
  if (environment.storage !== undefined) return environment.storage;
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function isTextReaderReady(environment: TextReaderEnvironment = {}): boolean {
  try {
    return storageFrom(environment)?.getItem(OCR_READY_KEY) === OCR_ASSETS_VERSION;
  } catch {
    return false;
  }
}

/** Reads one response to the end, reporting each chunk's size. */
async function drain(response: Response, onBytes: (count: number) => void): Promise<void> {
  const reader = response.body?.getReader();
  if (!reader) {
    onBytes((await response.arrayBuffer()).byteLength);
    return;
  }
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    onBytes(value.byteLength);
  }
}

export async function downloadTextReader(
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
  environment: TextReaderEnvironment = {},
): Promise<void> {
  throwIfAborted(signal);
  const fetchFile = environment.fetch ?? globalThis.fetch.bind(globalThis);
  const files = environment.files ?? OCR_ASSET_FILES;
  const total = files.reduce((sum, file) => sum + file.bytes, 0);
  const reporter = createProgressReporter(onProgress);
  let loaded = 0;

  try {
    for (const file of files) {
      const response = await fetchFile(file.url, { signal });
      if (!response.ok) {
        throw new Error(`The text reader couldn't be downloaded (${response.status}). Try again.`);
      }
      await drain(response, (count) => {
        loaded += count;
        // The reader still has to start: the trail stops short of the end
        // until it has.
        if (!signal?.aborted) reporter.report(Math.min(0.96, (loaded / total) * 0.96));
      });
      throwIfAborted(signal);
    }

    const engine = await (environment.engine
      ? environment.engine()
      : import("~/lib/models/shared").then((shared) => shared.appOcr()));
    try {
      await engine.load();
    } catch {
      throw new Error(OCR_START_FAILED_MESSAGE);
    } finally {
      // Onboarding has more steps before any session: free the memory. The
      // model loader starts the reader again when the app opens.
      engine.unload();
    }
    throwIfAborted(signal);
  } catch (error) {
    if (signal?.aborted) throw abortReason(signal);
    throw error;
  }

  try {
    storageFrom(environment)?.setItem(OCR_READY_KEY, OCR_ASSETS_VERSION);
  } catch {
    // Blocked site data: the step shows again next time, and the files are
    // most likely still in the HTTP cache, so it is quick.
  }
  reporter.finish();
}

export function createTextReaderAdapter(
  environment: TextReaderEnvironment = {},
): TextReaderAdapter {
  return {
    isReady: async () => isTextReaderReady(environment),
    download: (onProgress, signal) => downloadTextReader(onProgress, signal, environment),
  };
}
