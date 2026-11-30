import { describe, expect, it, vi } from "vitest";
import { OCR_ASSETS_VERSION } from "./assets";
import {
  createTextReaderAdapter,
  downloadTextReader,
  isTextReaderReady,
  OCR_READY_KEY,
  OCR_START_FAILED_MESSAGE,
} from "./download";

const FILES = [
  { url: "/ocr/a.tar", bytes: 300 },
  { url: "/ocr/b.wasm", bytes: 700 },
];

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
}

function fetchOf(sizes: Record<string, number>, status = 200) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const size = sizes[String(input)] ?? 0;
    return new Response(new Uint8Array(size), { status });
  }) as unknown as typeof fetch;
}

function engine(load: () => Promise<void> = async () => undefined) {
  return { load: vi.fn(load), unload: vi.fn() };
}

describe("downloadTextReader", () => {
  it("fetches every file from this origin, starts the reader once and records the set", async () => {
    const storage = memoryStorage();
    const fetchFile = fetchOf({ "/ocr/a.tar": 300, "/ocr/b.wasm": 700 });
    const reader = engine();
    const seen: number[] = [];

    await downloadTextReader((fraction) => seen.push(fraction), undefined, {
      fetch: fetchFile,
      storage,
      files: FILES,
      engine: () => reader,
    });

    expect(vi.mocked(fetchFile).mock.calls.map((call) => call[0])).toEqual([
      "/ocr/a.tar",
      "/ocr/b.wasm",
    ]);
    expect(reader.load).toHaveBeenCalledOnce();
    expect(reader.unload).toHaveBeenCalledOnce();
    expect(seen.at(-1)).toBe(1);
    expect(seen.slice(0, -1).every((fraction) => fraction <= 0.96)).toBe(true);
    expect([...seen].sort((a, b) => a - b)).toEqual(seen);
    expect(storage.getItem(OCR_READY_KEY)).toBe(OCR_ASSETS_VERSION);
    expect(isTextReaderReady({ storage })).toBe(true);
  });

  it("fails on a missing file and records nothing", async () => {
    const storage = memoryStorage();
    await expect(
      downloadTextReader(vi.fn(), undefined, {
        fetch: fetchOf({}, 404),
        storage,
        files: FILES,
        engine: () => engine(),
      }),
    ).rejects.toThrow(/couldn't be downloaded \(404\)/);
    expect(isTextReaderReady({ storage })).toBe(false);
  });

  it("is not done when the reader can't start on this device", async () => {
    const storage = memoryStorage();
    const reader = engine(async () => Promise.reject(new Error("no wasm")));
    const seen: number[] = [];
    await expect(
      downloadTextReader((fraction) => seen.push(fraction), undefined, {
        fetch: fetchOf({ "/ocr/a.tar": 300, "/ocr/b.wasm": 700 }),
        storage,
        files: FILES,
        engine: () => reader,
      }),
    ).rejects.toThrow(OCR_START_FAILED_MESSAGE);
    expect(seen).not.toContain(1);
    expect(reader.unload).toHaveBeenCalled();
    expect(isTextReaderReady({ storage })).toBe(false);
  });

  it("stops with the caller's reason when the screen is left", async () => {
    const controller = new AbortController();
    controller.abort(new Error("left"));
    await expect(
      downloadTextReader(vi.fn(), controller.signal, { fetch: fetchOf({}), files: FILES }),
    ).rejects.toThrow("left");
  });
});

describe("the readiness marker", () => {
  it("is false for another set of files and when storage is blocked", async () => {
    const storage = memoryStorage();
    storage.setItem(OCR_READY_KEY, "paddleocr-0.0.1");
    expect(isTextReaderReady({ storage })).toBe(false);
    expect(isTextReaderReady({ storage: null })).toBe(false);
    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => undefined,
    };
    await expect(createTextReaderAdapter({ storage: blocked }).isReady()).resolves.toBe(false);
  });
});
