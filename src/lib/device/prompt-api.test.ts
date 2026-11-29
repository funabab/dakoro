import { describe, expect, it, vi } from "vitest";
import {
  createPromptApiAdapter,
  downloadNano,
  NANO_CREATE_OPTIONS,
  type NanoAvailability,
  type NanoCreateOptions,
  type NanoDownloadMonitor,
  type NanoLanguageModel,
  type NanoSession,
  nanoNeedsDownload,
  type PromptApiEnvironment,
  promptApiStatus,
} from "./prompt-api";

function languageModel(availability: NanoAvailability | Error | DOMException): NanoLanguageModel {
  return {
    availability: vi.fn(async () => {
      if (typeof availability !== "string") throw availability;
      return availability;
    }),
    create: vi.fn(async () => ({ destroy: vi.fn() })),
  };
}

function monitorEmitting(fractions: readonly number[]): NanoDownloadMonitor {
  return {
    addEventListener: (_type, listener) => {
      for (const fraction of fractions) listener({ loaded: fraction });
    },
  };
}

describe("promptApiStatus", () => {
  it("is unsupported without LanguageModel", async () => {
    await expect(promptApiStatus({})).resolves.toEqual({ kind: "unsupported" });
  });

  it("is unsupported when LanguageModel has no availability()", async () => {
    const environment = { LanguageModel: {} } as unknown as PromptApiEnvironment;
    await expect(promptApiStatus(environment)).resolves.toEqual({ kind: "unsupported" });
  });

  it("is cannot-run, with no reasons, when Chrome reports unavailable", async () => {
    await expect(promptApiStatus({ LanguageModel: languageModel("unavailable") })).resolves.toEqual(
      {
        kind: "cannot-run",
        reasons: [],
      },
    );
  });

  it.each(["available", "downloadable", "downloading"] as const)(
    "is ok when Chrome reports %s",
    async (availability) => {
      await expect(
        promptApiStatus({ LanguageModel: languageModel(availability) }),
      ).resolves.toEqual({
        kind: "ok",
      });
    },
  );

  it("checks the same create options every Nano call uses", async () => {
    const model = languageModel("available");
    await promptApiStatus({ LanguageModel: model });

    expect(model.availability).toHaveBeenCalledWith(NANO_CREATE_OPTIONS);
    expect(NANO_CREATE_OPTIONS).toEqual({
      expectedInputs: [{ type: "text", languages: ["en"] }, { type: "image" }],
      expectedOutputs: [{ type: "text", languages: ["en"] }],
    });
  });

  it("names the message when availability() rejects", async () => {
    const reason = new DOMException("Blocked by policy", "NotAllowedError");
    await expect(promptApiStatus({ LanguageModel: languageModel(reason) })).resolves.toEqual({
      kind: "cannot-run",
      reasons: ["Blocked by policy"],
    });
  });
});

describe("nanoNeedsDownload", () => {
  it.each([
    ["downloadable", true],
    ["downloading", true],
    ["available", false],
    ["unavailable", false],
  ] as const)("is %s -> %s", async (availability, expected) => {
    await expect(nanoNeedsDownload({ LanguageModel: languageModel(availability) })).resolves.toBe(
      expected,
    );
  });

  it("is false without the Prompt API", async () => {
    await expect(nanoNeedsDownload({})).resolves.toBe(false);
  });

  it("checks the same create options as a real call", async () => {
    const model = languageModel("downloadable");
    await nanoNeedsDownload({ LanguageModel: model });
    expect(model.availability).toHaveBeenCalledWith(NANO_CREATE_OPTIONS);
  });
});

describe("createPromptApiAdapter", () => {
  it("answers status and the download question from one availability read", async () => {
    const model = languageModel("downloadable");
    const adapter = createPromptApiAdapter({ LanguageModel: model });

    await expect(adapter.check()).resolves.toEqual({
      status: { kind: "ok" },
      needsDownload: true,
    });
    expect(model.availability).toHaveBeenCalledOnce();
  });
});

describe("downloadNano", () => {
  it("downloads with a monotonic fraction, then destroys the session", async () => {
    const destroy = vi.fn();
    const create = vi.fn(async (options?: NanoCreateOptions) => {
      options?.monitor?.(monitorEmitting([0, 0, 0.4, 0.4, 0.9, 1, 2, -1]));
      return { destroy };
    });
    const model: NanoLanguageModel = { availability: vi.fn(), create };
    const seen: number[] = [];

    await downloadNano((fraction) => seen.push(fraction), undefined, { LanguageModel: model });

    expect(seen).toEqual([0, 0.4, 0.9, 0.99, 1]);
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        expectedInputs: NANO_CREATE_OPTIONS.expectedInputs,
        expectedOutputs: NANO_CREATE_OPTIONS.expectedOutputs,
        monitor: expect.any(Function),
      }),
    );
    expect(destroy).toHaveBeenCalledOnce();
  });

  it("stays at 0 then jumps when the monitor only moves at the end", async () => {
    const model: NanoLanguageModel = {
      availability: vi.fn(),
      create: vi.fn(async (options?: NanoCreateOptions) => {
        options?.monitor?.(monitorEmitting([0, 0, 0, 0, 0.95]));
        return { destroy: vi.fn() };
      }),
    };
    const seen: number[] = [];

    await downloadNano((fraction) => seen.push(fraction), undefined, { LanguageModel: model });

    expect(seen).toEqual([0, 0.95, 1]);
  });

  it("passes the abort signal to Chrome", async () => {
    const controller = new AbortController();
    const create = vi.fn(async () => ({ destroy: vi.fn() }));
    const model: NanoLanguageModel = { availability: vi.fn(), create };

    await downloadNano(vi.fn(), controller.signal, { LanguageModel: model });

    expect(create).toHaveBeenCalledWith(expect.objectContaining({ signal: controller.signal }));
  });

  it("does nothing when the signal is already aborted", async () => {
    const controller = new AbortController();
    const reason = new Error("stopped");
    controller.abort(reason);
    const create = vi.fn(async () => ({ destroy: vi.fn() }));
    const model: NanoLanguageModel = { availability: vi.fn(), create };

    await expect(downloadNano(vi.fn(), controller.signal, { LanguageModel: model })).rejects.toBe(
      reason,
    );
    expect(create).not.toHaveBeenCalled();
  });

  it("surfaces the caller's reason when Chrome aborts the create", async () => {
    const controller = new AbortController();
    const reason = new Error("stopped");
    const model: NanoLanguageModel = {
      availability: vi.fn(),
      create: vi.fn(
        (options?: NanoCreateOptions) =>
          new Promise<NanoSession>((_resolve, reject) => {
            options?.signal?.addEventListener("abort", () =>
              reject(new DOMException("Aborted", "AbortError")),
            );
          }),
      ),
    };

    const download = downloadNano(vi.fn(), controller.signal, { LanguageModel: model });
    controller.abort(reason);

    await expect(download).rejects.toBe(reason);
  });

  it("ignores download progress after an abort", async () => {
    const controller = new AbortController();
    const reason = new Error("stopped");
    let emit: ((loaded: number) => void) | undefined;
    let release: (() => void) | undefined;
    const model: NanoLanguageModel = {
      availability: vi.fn(),
      create: vi.fn(
        (options?: NanoCreateOptions) =>
          new Promise<NanoSession>((resolve) => {
            options?.monitor?.({
              addEventListener: (_type, listener) => {
                emit = (loaded) => listener({ loaded });
              },
            });
            release = () => resolve({ destroy: vi.fn() });
          }),
      ),
    };
    const seen: number[] = [];

    const download = downloadNano((fraction) => seen.push(fraction), controller.signal, {
      LanguageModel: model,
    });
    emit?.(0.3);
    controller.abort(reason);
    emit?.(0.6);
    release?.();

    await expect(download).rejects.toBe(reason);
    expect(seen).toEqual([0.3]);
  });

  it("destroys a session that resolves after an abort", async () => {
    const controller = new AbortController();
    const reason = new Error("stopped");
    const destroy = vi.fn();
    let release: (() => void) | undefined;
    const model: NanoLanguageModel = {
      availability: vi.fn(),
      create: vi.fn(
        () =>
          new Promise<NanoSession>((resolve) => {
            release = () => resolve({ destroy });
          }),
      ),
    };

    const download = downloadNano(vi.fn(), controller.signal, { LanguageModel: model });
    controller.abort(reason);
    release?.();

    await expect(download).rejects.toBe(reason);
    expect(destroy).toHaveBeenCalledOnce();
  });

  it("propagates an error from Chrome and does not claim success", async () => {
    const failure = new Error("disk full");
    const model: NanoLanguageModel = {
      availability: vi.fn(),
      create: vi.fn(async (options?: NanoCreateOptions) => {
        options?.monitor?.(monitorEmitting([0.3]));
        throw failure;
      }),
    };
    const seen: number[] = [];

    await expect(
      downloadNano((fraction) => seen.push(fraction), undefined, { LanguageModel: model }),
    ).rejects.toBe(failure);
    expect(seen).toEqual([0.3]);
  });

  it("fails clearly without the Prompt API", async () => {
    await expect(downloadNano(vi.fn())).rejects.toThrow(/Prompt API is not available/);
  });

  it("is what the adapter's download() calls", async () => {
    const create = vi.fn(async () => ({ destroy: vi.fn() }));
    const model: NanoLanguageModel = { availability: vi.fn(), create };
    const adapter = createPromptApiAdapter({ LanguageModel: model });
    await adapter.download(vi.fn());
    expect(create).toHaveBeenCalledOnce();
  });
});
