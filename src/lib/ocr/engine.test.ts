// @vitest-environment node
import { statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { prepareOcrAssets } from "../../../scripts/ocr-assets";
import { OCR_ASSET_FILES, OCR_WORKER_URL } from "./assets";
import { createOcrEngine, type OcrWorkerLike, ocrInitPayload } from "./engine";

interface Posted {
  kind: string;
  type: string;
  payload: unknown;
  requestId: number;
}

function fakeWorker(answer: (message: Posted) => unknown = () => ({})) {
  const posted: Posted[] = [];
  const worker: OcrWorkerLike & { terminated: boolean } = {
    onmessage: null,
    onerror: null,
    terminated: false,
    postMessage(message) {
      const request = message as Posted;
      posted.push(request);
      queueMicrotask(() => {
        try {
          worker.onmessage?.({
            data: {
              kind: "worker-transport-response",
              status: "success",
              requestId: request.requestId,
              payload: answer(request),
            },
          });
        } catch (error) {
          worker.onmessage?.({
            data: {
              kind: "worker-transport-response",
              status: "error",
              requestId: request.requestId,
              error: { message: (error as Error).message },
            },
          });
        }
      });
    },
    terminate() {
      worker.terminated = true;
    },
  };
  return { worker, posted };
}

function bitmap(): ImageBitmap {
  return { width: 1536, height: 960, close: vi.fn() } as unknown as ImageBitmap;
}

describe("the text reader's files", () => {
  it("lists every file at its real size", () => {
    prepareOcrAssets(process.cwd());
    for (const file of OCR_ASSET_FILES) {
      expect(statSync(resolve("public", `.${file.url}`)).size, file.url).toBe(file.bytes);
    }
    expect(OCR_ASSET_FILES.map((file) => file.url)).toContain(OCR_WORKER_URL);
  });

  it("are all on Dakoro's own origin", () => {
    for (const file of OCR_ASSET_FILES) expect(file.url.startsWith("/ocr/")).toBe(true);
    const init = JSON.stringify(ocrInitPayload("https://dakoro.example"));
    expect(
      init
        .match(/https?:\/\/[^"]+/g)
        ?.every((url) => url.startsWith("https://dakoro.example/ocr/")),
    ).toBe(true);
  });
});

describe("the init message", () => {
  it("is what the installed SDK sends for these options", async () => {
    const { PaddleOCR } = await import("@paddleocr/paddleocr-js");
    let captured: Posted | undefined;
    const instance = await PaddleOCR.create({
      textDetectionModelName: "PP-OCRv6_tiny_det",
      textDetectionModelAsset: {
        url: "https://dakoro.example/ocr/models/PP-OCRv6_tiny_det_onnx_infer.tar",
      },
      textRecognitionModelName: "PP-OCRv6_tiny_rec",
      textRecognitionModelAsset: {
        url: "https://dakoro.example/ocr/models/PP-OCRv6_tiny_rec_onnx_infer.tar",
      },
      worker: {
        createWorker: () =>
          ({
            postMessage(message: Posted) {
              captured = message;
            },
            terminate() {},
          }) as unknown as Worker,
      },
      ortOptions: {
        backend: "auto",
        wasmPaths: "https://dakoro.example/ocr/runtime-0.4.2-ort-1.24.3/",
      },
      initialize: false,
    });
    void instance.initialize().catch(() => undefined);
    await new Promise((done) => setTimeout(done, 20));

    expect(captured?.kind).toBe("worker-transport-request");
    expect(captured?.type).toBe("init");
    expect(ocrInitPayload("https://dakoro.example")).toEqual(captured?.payload);
  });
});

describe("the engine", () => {
  it("loads once, then reads a frame by handing the bitmap to the worker", async () => {
    const { worker, posted } = fakeWorker((request) =>
      request.type === "predict"
        ? [
            {
              image: { width: 1536, height: 960 },
              items: [{ text: "Inbox", score: 0.9, poly: [[0, 0]] }],
              runtime: { detProvider: "webgpu" },
            },
          ]
        : {},
    );
    const createWorker = vi.fn(() => worker);
    const engine = createOcrEngine({ createWorker, origin: "https://dakoro.example" });

    await Promise.all([engine.load(), engine.load()]);
    expect(engine.isLoaded()).toBe(true);
    const frame = bitmap();
    const reading = await engine.read(frame);

    expect(createWorker).toHaveBeenCalledOnce();
    expect(posted.map((message) => message.type)).toEqual(["init", "predict"]);
    expect(posted[1]?.payload).toEqual({
      sources: [{ kind: "imageBitmap", imageBitmap: frame }],
      params: { textDetLimitType: "max", textDetLimitSideLen: 1536 },
    });
    expect(reading).toEqual({
      items: [{ text: "Inbox", score: 0.9, poly: [[0, 0]] }],
      width: 1536,
      height: 960,
      provider: "webgpu",
    });
  });

  it("reports a failed start as the reader being unavailable, and starts fresh next time", async () => {
    let fail = true;
    const workers: ReturnType<typeof fakeWorker>["worker"][] = [];
    const engine = createOcrEngine({
      origin: "",
      createWorker: () => {
        const { worker } = fakeWorker(() => {
          if (fail) throw new Error("no wasm");
          return {};
        });
        workers.push(worker);
        return worker;
      },
    });
    await expect(engine.load()).rejects.toMatchObject({ name: "OcrUnavailableError" });
    expect(workers[0]?.terminated).toBe(true);
    expect(engine.isLoaded()).toBe(false);

    fail = false;
    await engine.load();
    expect(workers).toHaveLength(2);
  });

  it("closes a frame it could not read and fails pending reads when the worker dies", async () => {
    const engine = createOcrEngine({
      origin: "",
      createWorker: () => {
        throw new Error("Workers are off");
      },
    });
    const frame = bitmap();
    await expect(engine.read(frame)).rejects.toMatchObject({ name: "OcrUnavailableError" });
    expect(frame.close).toHaveBeenCalled();

    const silent: OcrWorkerLike = {
      onmessage: null,
      onerror: null,
      postMessage() {},
      terminate: vi.fn(),
    };
    const second = createOcrEngine({ origin: "", createWorker: () => silent });
    const loading = second.load();
    silent.onerror?.({ message: "crashed" });
    await expect(loading).rejects.toMatchObject({ name: "OcrUnavailableError" });
    expect(silent.terminate).toHaveBeenCalled();
  });

  it("unloads by stopping the worker", async () => {
    const { worker } = fakeWorker();
    const engine = createOcrEngine({ origin: "", createWorker: () => worker });
    await engine.load();
    engine.unload();
    expect(worker.terminated).toBe(true);
    expect(engine.isLoaded()).toBe(false);
  });
});
