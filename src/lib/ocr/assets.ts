/**
 * The files the on-device text reader needs (TECH-STACK 7.4). They are only
 * ever fetched on a device without Gemini Nano, and always from Dakoro's own
 * origin: no CDN is asked for a model or a runtime.
 *
 * - The two PP-OCRv6 tiny models are committed under `public/ocr/models/`.
 * - The PaddleOCR.js worker and the ONNX Runtime it was built with are copied
 *   from `node_modules` into `public/ocr/runtime-<version>/` by the Vite
 *   plugin in `scripts/ocr-assets.ts`, which reads this file. The folder
 *   name carries both versions, so Hosting can cache it for good.
 *
 * This module has no imports and no browser globals: the Vite config, the
 * unit tests and the app all read the same list.
 */

/** The exact `@paddleocr/paddleocr-js` version whose worker is shipped. */
export const PADDLEOCR_VERSION = "0.4.2";

/**
 * The ONNX Runtime Web version built into that worker. The wasm served
 * beside it must be this exact version, so `onnxruntime-web` is installed at
 * it and the plugin refuses to build when the two disagree.
 */
export const ORT_VERSION = "1.24.3";

/** The worker's file inside `@paddleocr/paddleocr-js/dist/assets/`. */
export const PADDLEOCR_WORKER_SOURCE = "worker-entry-C9UNuyOJ.js";

export const OCR_RUNTIME_DIR = `/ocr/runtime-${PADDLEOCR_VERSION}-ort-${ORT_VERSION}`;
export const OCR_MODELS_DIR = "/ocr/models";

export const OCR_WORKER_URL = `${OCR_RUNTIME_DIR}/paddleocr-worker.js`;
/** `ortOptions.wasmPaths`: the folder ONNX Runtime loads its wasm from. */
export const OCR_WASM_DIR = `${OCR_RUNTIME_DIR}/`;

export const OCR_DETECTION_MODEL = "PP-OCRv6_tiny_det";
export const OCR_RECOGNITION_MODEL = "PP-OCRv6_tiny_rec";
export const OCR_DETECTION_MODEL_URL = `${OCR_MODELS_DIR}/${OCR_DETECTION_MODEL}_onnx_infer.tar`;
export const OCR_RECOGNITION_MODEL_URL = `${OCR_MODELS_DIR}/${OCR_RECOGNITION_MODEL}_onnx_infer.tar`;

export interface OcrAssetFile {
  /** The path on Dakoro's origin. */
  readonly url: string;
  /**
   * The file's size in bytes, uncompressed. Hosting compresses responses, so
   * `Content-Length` is not the number of bytes the page reads; the download
   * step measures progress against these instead. A unit test checks them
   * against the real files.
   */
  readonly bytes: number;
}

/** Everything the download step fetches, in order. About 42 MB uncompressed. */
export const OCR_ASSET_FILES: readonly OcrAssetFile[] = [
  { url: OCR_DETECTION_MODEL_URL, bytes: 1_792_000 },
  { url: OCR_RECOGNITION_MODEL_URL, bytes: 4_526_080 },
  { url: OCR_WORKER_URL, bytes: 11_341_486 },
  { url: `${OCR_RUNTIME_DIR}/ort-wasm-simd-threaded.jsep.mjs`, bytes: 46_595 },
  { url: `${OCR_RUNTIME_DIR}/ort-wasm-simd-threaded.jsep.wasm`, bytes: 25_014_754 },
];

/**
 * Names the set of files above. The download step stores it once every file
 * has arrived; a different value means this browser has an older set (or
 * none) and the step is shown again.
 */
export const OCR_ASSETS_VERSION = `paddleocr-${PADDLEOCR_VERSION}+ort-${ORT_VERSION}+ppocrv6-tiny`;
