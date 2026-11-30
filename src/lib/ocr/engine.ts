import type { OcrItem } from "~/lib/session/ocr-payload";
import {
  OCR_DETECTION_MODEL,
  OCR_DETECTION_MODEL_URL,
  OCR_RECOGNITION_MODEL,
  OCR_RECOGNITION_MODEL_URL,
  OCR_WASM_DIR,
  OCR_WORKER_URL,
} from "./assets";

/**
 * The on-device text reader for devices without Gemini Nano (PRD 8.2,
 * TECH-STACK 7.4): PaddleOCR.js with the PP-OCRv6 tiny models, in a Web
 * Worker so a read never freezes the page, on WebGPU where the device has it
 * and on WebAssembly otherwise.
 *
 * The worker is the SDK's own prebuilt one, served from Dakoro's origin and
 * driven here through its small message protocol. Nothing from the SDK is in
 * the app's bundle, so a device with Gemini Nano downloads none of it. The
 * `init` message below is what `PaddleOCR.create()` sends for these options;
 * `engine.test.ts` checks it against the installed SDK, so a version bump
 * that changes the protocol fails a test, not a session.
 *
 * The frame goes to the worker as an `ImageBitmap` and stays on the device:
 * the worker fetches only its own model and wasm files, from this origin.
 */

const REQUEST_KIND = "worker-transport-request";
const RESPONSE_KIND = "worker-transport-response";

export interface OcrReading {
  readonly items: readonly OcrItem[];
  readonly width: number;
  readonly height: number;
  /** "webgpu" or "wasm": what the models ran on. */
  readonly provider: string;
}

export interface OcrEngine {
  /** Starts the worker and loads both models. Safe to call again. */
  load(): Promise<void>;
  /** Reads one frame. The bitmap is handed to the worker and closed there. */
  read(frame: ImageBitmap): Promise<OcrReading>;
  /** Stops the worker and frees the models; the next `load()` starts again. */
  unload(): void;
  isLoaded(): boolean;
}

/** The reader can't run right now; the session's reload path handles it. */
export class OcrUnavailableError extends Error {
  constructor(message: string) {
    super(`The on-device text reader is not available. ${message}`);
    this.name = "OcrUnavailableError";
  }
}

export interface OcrWorkerLike {
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: ((event: { message?: string }) => void) | null;
  postMessage(message: unknown, transfer?: Transferable[]): void;
  terminate(): void;
}

export interface OcrEngineOptions {
  createWorker?: () => OcrWorkerLike;
  /** The page's origin; the worker resolves its files against it. */
  origin?: string;
}

/** What `PaddleOCR.create()` resolves these options to (see the file comment). */
export function ocrInitPayload(origin: string) {
  const detection = {
    limit_side_len: 64,
    limit_type: "min",
    max_side_limit: 4000,
    thresh: 0.3,
    box_thresh: 0.6,
    unclip_ratio: 1.5,
  };
  return {
    options: {
      pipelineConfig: {
        pipelineName: "OCR",
        raw: {
          pipeline_name: "OCR",
          text_type: "general",
          use_doc_preprocessor: false,
          use_textline_orientation: false,
          SubPipelines: {
            DocPreprocessor: {
              pipeline_name: "doc_preprocessor",
              use_doc_orientation_classify: false,
              use_doc_unwarping: false,
              SubModules: {
                DocOrientationClassify: {
                  module_name: "doc_text_orientation",
                  model_name: "PP-LCNet_x1_0_doc_ori",
                  model_dir: null,
                },
                DocUnwarping: {
                  module_name: "image_unwarping",
                  model_name: "UVDoc",
                  model_dir: null,
                },
              },
            },
          },
          SubModules: {
            TextDetection: {
              module_name: "text_detection",
              model_name: "PP-OCRv5_mobile_det",
              model_dir: null,
              ...detection,
            },
            TextLineOrientation: {
              module_name: "textline_orientation",
              model_name: "PP-LCNet_x1_0_textline_ori",
              model_dir: null,
              batch_size: 6,
            },
            TextRecognition: {
              module_name: "text_recognition",
              model_name: "PP-OCRv5_mobile_rec",
              model_dir: null,
              batch_size: 6,
              score_thresh: 0,
            },
          },
        },
        warnings: [
          "DocPreprocessor is not yet supported in PaddleOCR.js: config will be ignored for now.",
          "TextLineOrientation is not yet supported in PaddleOCR.js: config will be ignored for now.",
        ],
        unsupportedFeatures: ["DocPreprocessor", "TextLineOrientation"],
        modelSelection: {
          textDetectionModelName: OCR_DETECTION_MODEL,
          textRecognitionModelName: OCR_RECOGNITION_MODEL,
        },
        assets: {
          det: { url: `${origin}${OCR_DETECTION_MODEL_URL}` },
          rec: { url: `${origin}${OCR_RECOGNITION_MODEL_URL}` },
        },
        runtimeDefaults: {
          text_det_limit_side_len: detection.limit_side_len,
          text_det_limit_type: detection.limit_type,
          text_det_max_side_limit: detection.max_side_limit,
          text_det_thresh: detection.thresh,
          text_det_box_thresh: detection.box_thresh,
          text_det_unclip_ratio: detection.unclip_ratio,
          text_rec_score_thresh: 0,
        },
        pipelineBatchSize: 1,
        textDetectionBatchSize: 1,
        textRecognitionBatchSize: 6,
      },
      // WebGPU where there is an adapter, WebAssembly otherwise. The wasm is
      // this origin's copy, the exact version the worker was built with.
      ortOptions: {
        backend: "auto",
        wasmPaths: `${origin}${OCR_WASM_DIR}`,
        disableWasmProxy: true,
      },
    },
  };
}

function defaultWorker(): OcrWorkerLike {
  return new Worker(OCR_WORKER_URL, {
    type: "module",
    name: "dakoro-text-reader",
  }) as unknown as OcrWorkerLike;
}

interface Pending {
  resolve(payload: unknown): void;
  reject(error: Error): void;
}

interface PredictResult {
  image?: { width?: number; height?: number };
  items?: readonly OcrItem[];
  runtime?: { detProvider?: string };
}

export function createOcrEngine(options: OcrEngineOptions = {}): OcrEngine {
  const createWorker = options.createWorker ?? defaultWorker;
  let worker: OcrWorkerLike | null = null;
  let loading: Promise<void> | null = null;
  let loaded = false;
  let nextRequestId = 1;
  const pending = new Map<number, Pending>();

  function failAll(error: Error): void {
    for (const request of pending.values()) request.reject(error);
    pending.clear();
  }

  function stop(): void {
    const current = worker;
    worker = null;
    loaded = false;
    loading = null;
    try {
      current?.terminate();
    } catch {
      // Already gone.
    }
  }

  function start(): OcrWorkerLike {
    if (worker) return worker;
    let created: OcrWorkerLike;
    try {
      created = createWorker();
    } catch (error) {
      throw new OcrUnavailableError(error instanceof Error ? error.message : String(error));
    }
    created.onmessage = (event) => {
      const message = event.data as {
        kind?: string;
        status?: string;
        requestId?: number;
        payload?: unknown;
        error?: { message?: string };
      } | null;
      if (!message || message.kind !== RESPONSE_KIND || message.requestId === undefined) return;
      const request = pending.get(message.requestId);
      if (!request) return;
      pending.delete(message.requestId);
      if (message.status === "success") request.resolve(message.payload);
      else request.reject(new OcrUnavailableError(message.error?.message ?? "It failed."));
    };
    created.onerror = (event) => {
      // A worker that failed to load or crashed can't answer anything: drop
      // it, so the next load starts a fresh one.
      const error = new OcrUnavailableError(event.message ?? "Its worker stopped.");
      if (worker === created) stop();
      failAll(error);
    };
    worker = created;
    return created;
  }

  function request(
    type: string,
    payload: unknown,
    transfer: Transferable[] = [],
  ): Promise<unknown> {
    const target = start();
    const requestId = nextRequestId;
    nextRequestId += 1;
    return new Promise((resolve, reject) => {
      pending.set(requestId, { resolve, reject });
      try {
        target.postMessage({ kind: REQUEST_KIND, type, payload, requestId }, transfer);
      } catch (error) {
        pending.delete(requestId);
        reject(new OcrUnavailableError(error instanceof Error ? error.message : String(error)));
      }
    });
  }

  function load(): Promise<void> {
    if (loaded) return Promise.resolve();
    loading ??= request(
      "init",
      ocrInitPayload(options.origin ?? globalThis.location?.origin ?? ""),
    ).then(
      () => {
        loaded = true;
        loading = null;
      },
      (error: unknown) => {
        stop();
        failAll(error instanceof Error ? error : new OcrUnavailableError(String(error)));
        throw error;
      },
    );
    return loading;
  }

  return {
    load,

    async read(frame) {
      try {
        await load();
      } catch (error) {
        frame.close();
        throw error;
      }
      const longSide = Math.max(frame.width, frame.height);
      const results = (await request(
        "predict",
        {
          sources: [{ kind: "imageBitmap", imageBitmap: frame }],
          // The detector must see the frame at the size it was drawn, not at
          // its own default limit.
          params: { textDetLimitType: "max", textDetLimitSideLen: longSide },
        },
        [frame],
      )) as readonly PredictResult[] | null;
      const result = results?.[0];
      if (!result) throw new OcrUnavailableError("It returned nothing.");
      return {
        items: result.items ?? [],
        width: result.image?.width ?? 0,
        height: result.image?.height ?? 0,
        provider: result.runtime?.detProvider ?? "unknown",
      };
    },

    unload() {
      stop();
      failAll(new OcrUnavailableError("It was unloaded."));
    },

    isLoaded: () => loaded,
  };
}
