// Puts the on-device text reader's runtime where the app can fetch it from
// its own origin (TECH-STACK 7.4): the PaddleOCR.js worker and the ONNX
// Runtime wasm it was built with are copied from node_modules into
// public/ocr/runtime-<versions>/, which is git-ignored. Vite then serves that
// folder in dev and copies it into the build like any other public file. The
// two model archives are committed in public/ocr/models/.
//
// The copy refuses to run when the installed packages are not the exact
// versions src/lib/ocr/assets.ts names, or when the worker was built with a
// different ONNX Runtime than the wasm beside it: a mismatch there fails at
// run time, on a user's device, in a way no test here would see.
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { Plugin } from "vite";
import {
  OCR_RUNTIME_DIR,
  ORT_VERSION,
  PADDLEOCR_VERSION,
  PADDLEOCR_WORKER_SOURCE,
} from "../src/lib/ocr/assets.ts";

/**
 * The folder of an installed package. Both are direct dependencies, pinned
 * exactly, so pnpm links them at the project's own node_modules.
 */
function packageDir(root: string, name: string): string {
  const dir = resolve(root, "node_modules", name);
  if (!existsSync(join(dir, "package.json"))) {
    throw new Error(`${name} is not installed; run pnpm install.`);
  }
  return dir;
}

function packageVersion(dir: string): string {
  const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as {
    version: string;
  };
  return manifest.version;
}

/** The source and destination of every copied file. */
export function ocrRuntimeFiles(root: string = process.cwd()) {
  const sdk = packageDir(root, "@paddleocr/paddleocr-js");
  const ort = packageDir(root, "onnxruntime-web");
  const sdkVersion = packageVersion(sdk);
  const ortVersion = packageVersion(ort);
  if (sdkVersion !== PADDLEOCR_VERSION) {
    throw new Error(
      `@paddleocr/paddleocr-js is ${sdkVersion}, but src/lib/ocr/assets.ts names ${PADDLEOCR_VERSION}.`,
    );
  }
  if (ortVersion !== ORT_VERSION) {
    throw new Error(
      `onnxruntime-web is ${ortVersion}, but src/lib/ocr/assets.ts names ${ORT_VERSION}.`,
    );
  }
  const out = resolve(root, `public${OCR_RUNTIME_DIR}`);
  return {
    worker: join(sdk, "dist/assets", PADDLEOCR_WORKER_SOURCE),
    files: [
      {
        from: join(sdk, "dist/assets", PADDLEOCR_WORKER_SOURCE),
        to: join(out, "paddleocr-worker.js"),
      },
      ...["ort-wasm-simd-threaded.jsep.mjs", "ort-wasm-simd-threaded.jsep.wasm"].map((name) => ({
        from: join(ort, "dist", name),
        to: join(out, name),
      })),
    ],
  };
}

/** Copies the runtime into public/ when it is missing or a different size. */
export function prepareOcrAssets(root: string = process.cwd()): string[] {
  const { worker, files } = ocrRuntimeFiles(root);
  if (!readFileSync(worker, "utf8").includes(`ONNX Runtime Web v${ORT_VERSION}`)) {
    throw new Error(
      `The PaddleOCR.js worker was not built with ONNX Runtime Web ${ORT_VERSION}; update ORT_VERSION and the onnxruntime-web pin together.`,
    );
  }
  for (const { from, to } of files) {
    if (existsSync(to) && statSync(to).size === statSync(from).size) continue;
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(from, to);
  }
  return files.map((file) => file.to);
}

/** The Vite plugin: one copy before the dev server or a build reads public/. */
export function ocrAssets(): Plugin {
  return {
    name: "dakoro:ocr-assets",
    config() {
      prepareOcrAssets();
    },
  };
}
