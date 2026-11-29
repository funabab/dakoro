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
      status: { kind: "cannot-run", reasons: [] },
      needsDownload: true,
      download: { steps: [0.5, 1] },
    });
    const seen: number[] = [];

    await expect(fake.check()).resolves.toEqual({
      status: { kind: "cannot-run", reasons: [] },
      needsDownload: true,
    });
    await fake.download((fraction) => seen.push(fraction));

    expect(seen).toEqual([0.5, 0.99, 1]);
    expect(fake.downloads).toBe(1);
  });

  it("can fail the download", async () => {
    const failure = new Error("no space");
    const fake = createFakePromptApi({ download: failure });
    await expect(fake.download(vi.fn())).rejects.toBe(failure);
  });
});

describe("createFakeVoiceModel", () => {
  it("answers readiness and records downloads", async () => {
    const fake = createFakeVoiceModel({ ready: false, download: { steps: [1] } });
    await expect(fake.isReady()).resolves.toBe(false);
    await fake.download(vi.fn());
    expect(fake.downloads).toBe(1);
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
  });

  it("has no quality when the browser is unsupported", async () => {
    const fake = createFakeSpeech({ status: "unsupported" });
    await expect(fake.check()).resolves.toEqual({ status: "unsupported" });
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
});
