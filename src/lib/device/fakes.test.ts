import { describe, expect, it, vi } from "vitest";
import {
  createFakeDeviceChecks,
  createFakePromptApi,
  createFakeSpeech,
  createFakeVoiceModel,
  fakeDeviceScenarios,
  runFakeDownload,
} from "./fakes";

describe("runFakeDownload", () => {
  it("emits the default steps", async () => {
    const seen: number[] = [];
    await runFakeDownload({}, (fraction) => seen.push(fraction));
    expect(seen).toEqual([0.25, 0.5, 0.75, 1]);
  });

  it("can stall at 0 and then jump", async () => {
    const seen: number[] = [];
    await runFakeDownload({ steps: [0, 0, 0, 0, 0.8, 1] }, (fraction) => seen.push(fraction));
    expect(seen).toEqual([0, 0, 0, 0, 0.8, 1]);
  });

  it("can fail mid-download", async () => {
    const seen: number[] = [];
    await expect(
      runFakeDownload({ steps: [0.1, 0.2, 0.3], errorAfter: 2 }, (fraction) => seen.push(fraction)),
    ).rejects.toThrow("fake download failed");
    expect(seen).toEqual([0.1, 0.2]);
  });

  it("stops when aborted between steps", async () => {
    const controller = new AbortController();
    const reason = new Error("stopped");
    const seen: number[] = [];

    await expect(
      runFakeDownload(
        { steps: [0.2, 0.4, 0.6] },
        (fraction) => {
          seen.push(fraction);
          if (fraction === 0.4) controller.abort(reason);
        },
        controller.signal,
      ),
    ).rejects.toBe(reason);
    expect(seen).toEqual([0.2, 0.4]);
  });

  it("holds the first phase until the page releases it", async () => {
    const seen: number[] = [];

    const run = runFakeDownload({ holdAtStart: true, steps: [0.5, 1] }, (fraction) =>
      seen.push(fraction),
    );

    expect(seen).toEqual([]);
    expect(window.__fakeDownload).toBeDefined();

    window.__fakeDownload?.release();
    await run;

    expect(seen).toEqual([0.5, 1]);
    expect(window.__fakeDownload).toBeUndefined();
  });

  it("leaves a held download when the caller aborts", async () => {
    const controller = new AbortController();
    const reason = new Error("stopped");

    const run = runFakeDownload({ holdAtStart: true }, () => undefined, controller.signal);
    controller.abort(reason);

    await expect(run).rejects.toBe(reason);
    expect(window.__fakeDownload).toBeUndefined();
  });

  it("does not start when already aborted", async () => {
    const controller = new AbortController();
    const reason = new Error("stopped");
    controller.abort(reason);
    const onProgress = vi.fn();

    await expect(runFakeDownload({}, onProgress, controller.signal)).rejects.toBe(reason);
    expect(onProgress).not.toHaveBeenCalled();
  });
});

describe("createFakePromptApi", () => {
  it("answers the configured check and records downloads", async () => {
    const fake = createFakePromptApi({
      needsDownload: true,
      download: { steps: [0.5, 1] },
    });
    const seen: number[] = [];

    await expect(fake.check()).resolves.toEqual({
      status: { kind: "ok", downloading: false },
      needsDownload: true,
    });
    await fake.download((fraction) => seen.push(fraction));

    expect(seen).toEqual([0.5, 0.99, 1]);
    expect(fake.downloads).toBe(1);
  });

  it("never asks for a download when the model cannot run", async () => {
    const fake = createFakePromptApi({
      status: { kind: "cannot-run", reasons: [] },
      needsDownload: true,
    });

    await expect(fake.check()).resolves.toEqual({
      status: { kind: "cannot-run", reasons: [] },
      needsDownload: false,
    });
  });

  it("stops asking for the download once it succeeds", async () => {
    const fake = createFakePromptApi({ needsDownload: true, download: { steps: [1] } });

    await fake.download(vi.fn());

    await expect(fake.check()).resolves.toEqual({
      status: { kind: "ok", downloading: false },
      needsDownload: false,
    });
  });

  it("can fail the download", async () => {
    const failure = new Error("no space");
    const fake = createFakePromptApi({ download: failure });
    await expect(fake.download(vi.fn())).rejects.toBe(failure);
  });

  it("rejects the download without the Prompt API, like the real adapter", async () => {
    const fake = createFakePromptApi({ status: { kind: "unsupported" } });

    await expect(fake.download(vi.fn())).rejects.toThrow(/Prompt API is not available/);
    expect(fake.downloads).toBe(0);
  });

  it("surfaces an abort before any other download failure", async () => {
    const controller = new AbortController();
    const reason = new Error("stopped");
    controller.abort(reason);
    const fake = createFakePromptApi({ status: { kind: "unsupported" } });

    await expect(fake.download(vi.fn(), controller.signal)).rejects.toBe(reason);
    expect(fake.downloads).toBe(0);
  });
});

describe("createFakeVoiceModel", () => {
  it("answers readiness and records downloads", async () => {
    const fake = createFakeVoiceModel({ ready: false, download: { steps: [1] } });
    await expect(fake.isReady()).resolves.toBe(false);
    await fake.download(vi.fn());
    expect(fake.downloads).toBe(1);
  });

  it("is ready once the download succeeds", async () => {
    const fake = createFakeVoiceModel({ ready: false, download: { steps: [1] } });

    await fake.download(vi.fn());

    await expect(fake.isReady()).resolves.toBe(true);
  });

  it("stays not ready when the download fails", async () => {
    const fake = createFakeVoiceModel({ ready: false, download: new Error("save failed") });

    await expect(fake.download(vi.fn())).rejects.toThrow("save failed");
    await expect(fake.isReady()).resolves.toBe(false);
  });

  it("fails fast when the browser keeps no site data", async () => {
    const fake = createFakeVoiceModel({ canSave: false });

    await expect(fake.download(vi.fn())).rejects.toThrow(/keeping site data/);
    await expect(fake.isReady()).resolves.toBe(false);
    expect(fake.downloads).toBe(0);
  });

  it("surfaces an abort before the storage failure", async () => {
    const controller = new AbortController();
    const reason = new Error("stopped");
    controller.abort(reason);
    const fake = createFakeVoiceModel({ canSave: false });

    await expect(fake.download(vi.fn(), controller.signal)).rejects.toBe(reason);
    expect(fake.downloads).toBe(0);
  });
});

describe("createFakeSpeech", () => {
  it("answers the check and records installs", async () => {
    const fake = createFakeSpeech({ status: "missing", installResult: false });
    await expect(fake.check()).resolves.toEqual({ status: "missing", quality: "command" });
    await expect(fake.install()).resolves.toBe(false);
    expect(fake.installs).toBe(1);
  });

  it("can settle on dictation quality", async () => {
    const fake = createFakeSpeech({ quality: "dictation" });
    await expect(fake.check()).resolves.toEqual({ status: "ready", quality: "dictation" });
    expect(fake.quality()).toBe("dictation");
  });

  it("has no quality when the browser is unsupported", async () => {
    const fake = createFakeSpeech({ status: "unsupported" });
    await expect(fake.check()).resolves.toEqual({ status: "unsupported" });
    expect(fake.quality()).toBeUndefined();
  });

  it("probes and installs when the click comes before any check", async () => {
    const fake = createFakeSpeech({ status: "missing", quality: "dictation" });

    await expect(fake.install()).resolves.toBe(true);

    expect(fake.quality()).toBe("dictation");
    expect(fake.installs).toBe(1);
  });

  it("refuses to install without a pack", async () => {
    const fake = createFakeSpeech({ status: "unsupported" });

    await expect(fake.install()).rejects.toThrow(/no on-device speech pack/);
    expect(fake.installs).toBe(0);
  });

  it("is ready after a successful install", async () => {
    const fake = createFakeSpeech({ status: "missing" });

    await fake.install();

    await expect(fake.check()).resolves.toEqual({ status: "ready", quality: "command" });
  });

  it("stays missing when Chrome refuses the install", async () => {
    const fake = createFakeSpeech({ status: "missing", installResult: false });

    await fake.install();

    await expect(fake.check()).resolves.toEqual({ status: "missing", quality: "command" });
  });

  it("can fail the install", async () => {
    const failure = new Error("no click");
    const fake = createFakeSpeech({ installError: failure });
    await expect(fake.install()).rejects.toBe(failure);
  });
});

describe("fakeDeviceScenarios", () => {
  it("describes every situation the screens offer", async () => {
    await expect(
      createFakeDeviceChecks(fakeDeviceScenarios.everythingReady).missingSteps(),
    ).resolves.toEqual([]);
    await expect(
      createFakeDeviceChecks(fakeDeviceScenarios.unsupported).missingSteps(),
    ).resolves.toEqual(["prompt-api"]);
    await expect(
      createFakeDeviceChecks(fakeDeviceScenarios.cannotRun).missingSteps(),
    ).resolves.toEqual(["prompt-api"]);
    await expect(
      createFakeDeviceChecks(fakeDeviceScenarios.needsDownload).missingSteps(),
    ).resolves.toEqual(["nano-download"]);
    await expect(
      createFakeDeviceChecks(fakeDeviceScenarios.slowDownloads).missingSteps(),
    ).resolves.toEqual(["nano-download", "voice-download", "speech"]);
    await expect(
      createFakeDeviceChecks(fakeDeviceScenarios.stalledAtZero).missingSteps(),
    ).resolves.toEqual(["nano-download", "voice-download", "speech"]);
    await expect(
      createFakeDeviceChecks(fakeDeviceScenarios.errorMidDownload).missingSteps(),
    ).resolves.toEqual(["nano-download", "voice-download", "speech"]);
  });

  it("exposes the underlying fakes for the demo controls", async () => {
    const checks = createFakeDeviceChecks(fakeDeviceScenarios.errorMidDownload);
    const seen: number[] = [];

    await expect(
      checks.promptApiAdapter.download((fraction) => seen.push(fraction)),
    ).rejects.toThrow("fake download failed");
    expect(seen).toEqual([0.2, 0.4]);
    expect(checks.promptApiAdapter.downloads).toBe(1);
  });

  it("clears the steps once the downloads and the install succeed", async () => {
    const checks = createFakeDeviceChecks({
      promptApi: { needsDownload: true },
      voiceModel: { ready: false },
      speech: { status: "missing" },
    });

    await expect(checks.missingSteps()).resolves.toEqual([
      "nano-download",
      "voice-download",
      "speech",
    ]);

    await checks.promptApiAdapter.download(vi.fn());
    await checks.voiceModelAdapter.download(vi.fn());
    await checks.speechAdapter.install();

    await expect(checks.missingSteps()).resolves.toEqual([]);
  });
});
