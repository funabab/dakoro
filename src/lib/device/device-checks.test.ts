import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createFakeDeviceChecks,
  createFakePromptApi,
  createFakeSpeech,
  createFakeVoiceModel,
} from "#test/device-fakes";
import { createDeviceChecks } from "./device-checks";
import type { PromptApiAdapter } from "./prompt-api";
import { isVoiceInputOff, setVoiceInputOff } from "./voice-input";

function checks(options: Parameters<typeof createFakeDeviceChecks>[0] = {}) {
  return createFakeDeviceChecks(options);
}

describe("createDeviceChecks", () => {
  it("answers cloud, not the reason, when Nano cannot run", async () => {
    const promptApi = createFakePromptApi({
      status: { kind: "cannot-run", reasons: ["no disk"] },
    });
    const device = createDeviceChecks({ promptApi });
    await expect(device.promptApi()).resolves.toEqual({ kind: "cloud" });
  });

  it("never returns the blocking step for a browser without the Prompt API", async () => {
    const steps = await checks({ promptApi: { status: { kind: "unsupported" } } }).missingSteps();
    expect(steps).not.toContain("prompt-api");
    expect(steps[0]).toBe("cloud-notice");
  });

  it("never returns the blocking step when Nano cannot run", async () => {
    const steps = await checks({
      promptApi: { status: { kind: "cannot-run", reasons: [] } },
    }).missingSteps();
    expect(steps).not.toContain("prompt-api");
    expect(steps[0]).toBe("cloud-notice");
  });

  it("lists every missing device step in onboarding order", async () => {
    await expect(
      checks({
        promptApi: { needsDownload: true },
        voiceModel: { ready: false },
        speech: { status: "missing" },
      }).missingSteps(),
    ).resolves.toEqual(["nano-download", "voice-download", "speech"]);
  });

  it("returns nothing when every device step is ready", async () => {
    await expect(checks().missingSteps()).resolves.toEqual([]);
  });

  it("skips the speech step when the browser has no on-device recognition", async () => {
    await expect(
      checks({
        promptApi: { needsDownload: false },
        voiceModel: { ready: false },
        speech: { status: "unsupported" },
      }).missingSteps(),
    ).resolves.toEqual(["voice-download"]);
  });

  it("never returns buddy-setup: it is account data, not a device check", async () => {
    const scenarios = [
      {},
      { promptApi: { needsDownload: true } },
      { voiceModel: { ready: false } },
      { speech: { status: "missing" } },
    ] as const;

    for (const scenario of scenarios) {
      await expect(checks(scenario).missingSteps()).resolves.not.toContain("buddy-setup");
    }
  });

  it("reads Nano availability once for both answers", async () => {
    const check = vi.fn(async () => ({
      status: { kind: "ok", downloading: false } as const,
      needsDownload: true,
    }));
    const device = createDeviceChecks({
      promptApi: { check, download: vi.fn() },
      voiceModel: createFakeVoiceModel(),
      speech: createFakeSpeech(),
    });

    await expect(device.missingSteps()).resolves.toEqual(["nano-download"]);
    expect(check).toHaveBeenCalledOnce();
  });

  it("falls back to the Prompt API step when its check fails", async () => {
    const promptApi: PromptApiAdapter = {
      check: async () => {
        throw new Error("availability blew up");
      },
      download: vi.fn(),
    };
    const device = createDeviceChecks({
      promptApi,
      voiceModel: createFakeVoiceModel(),
      speech: createFakeSpeech(),
    });

    await expect(device.missingSteps()).resolves.toEqual(["prompt-api"]);
  });

  it("still asks for the voice step when the cache check fails", async () => {
    const voiceModel = {
      isReady: async () => {
        throw new Error("storage blocked");
      },
      download: vi.fn(),
    };
    const device = createDeviceChecks({
      promptApi: createFakePromptApi(),
      voiceModel,
      speech: createFakeSpeech(),
    });

    await expect(device.missingSteps()).resolves.toEqual(["voice-download"]);
  });

  it("skips the optional speech step when its check fails", async () => {
    const speech = {
      check: async () => {
        throw new Error("speech broke");
      },
      quality: () => undefined,
      install: vi.fn(),
    };
    const device = createDeviceChecks({
      promptApi: createFakePromptApi(),
      voiceModel: createFakeVoiceModel(),
      speech,
    });

    await expect(device.missingSteps()).resolves.toEqual([]);
  });

  it("works with the real adapters in a browser without the APIs", async () => {
    // jsdom has neither LanguageModel, Cache API nor SpeechRecognition, and
    // is no Chromium browser: it still gets the cloud reader's steps.
    const steps = await createDeviceChecks().missingSteps();
    expect(steps).not.toContain("prompt-api");
    expect(steps.slice(0, 2)).toEqual(["cloud-notice", "reader-download"]);
  });
});

describe("the voice input flag", () => {
  afterEach(() => setVoiceInputOff(false));

  it("turns voice input off when the browser has no on-device pack", async () => {
    setVoiceInputOff(false);
    await checks({ speech: { status: "unsupported" } }).missingSteps();
    expect(isVoiceInputOff()).toBe(true);
  });

  it("leaves voice input on when the pack is ready", async () => {
    setVoiceInputOff(true);
    await checks({ speech: { status: "ready" } }).missingSteps();
    expect(isVoiceInputOff()).toBe(false);
  });

  it("turns voice input off when the speech check fails", async () => {
    setVoiceInputOff(false);
    const speech = {
      check: async () => {
        throw new Error("speech broke");
      },
      quality: () => undefined,
      install: vi.fn(),
    };
    await createDeviceChecks({
      promptApi: createFakePromptApi(),
      voiceModel: createFakeVoiceModel(),
      speech,
    }).missingSteps();
    expect(isVoiceInputOff()).toBe(true);
  });

  it("reports a missing pack whatever the user chose; the account decides the step", async () => {
    // A Skip is the account's setting (PRD 9.15): the gate leaves the step
    // out for an account that skipped. The device check only says what this
    // browser can do, and keeps the mic off until the pack is here.
    setVoiceInputOff(true);
    await expect(checks({ speech: { status: "missing" } }).missingSteps()).resolves.toContain(
      "speech",
    );
    expect(isVoiceInputOff()).toBe(true);
  });

  it("clears the key an earlier build kept the Skip under", async () => {
    window.localStorage.setItem("dakoro.voice-input-choice", "off");
    await checks({ speech: { status: "ready" } }).missingSteps();
    expect(window.localStorage.getItem("dakoro.voice-input-choice")).toBeNull();
    expect(isVoiceInputOff()).toBe(false);
  });
});

describe("a browser without Gemini Nano", () => {
  const noNano = createFakePromptApi({ status: { kind: "unsupported" } });
  const cannotRun = createFakePromptApi({ status: { kind: "cannot-run", reasons: [] } });
  const reader = (ready: boolean) => ({
    isReady: async () => ready,
    download: vi.fn(async () => undefined),
  });

  it("uses the cloud reader instead of being blocked", async () => {
    for (const promptApi of [noNano, cannotRun]) {
      const device = createDeviceChecks({
        promptApi,
        voiceModel: createFakeVoiceModel({ ready: true }),
        speech: createFakeSpeech({ status: "ready" }),
        textReader: reader(false),
      });
      await expect(device.promptApi()).resolves.toEqual({ kind: "cloud" });
      await expect(device.missingSteps()).resolves.toEqual(["cloud-notice", "reader-download"]);
    }
  });

  it("asks only for the notice once the text reader is downloaded, and never for Nano", async () => {
    const device = createDeviceChecks({
      promptApi: noNano,
      voiceModel: createFakeVoiceModel({ ready: false }),
      speech: createFakeSpeech({ status: "missing" }),
      textReader: reader(true),
    });
    await expect(device.missingSteps()).resolves.toEqual([
      "cloud-notice",
      "voice-download",
      "speech",
    ]);
  });

  it("downloads the text reader through its adapter", async () => {
    const textReader = reader(false);
    const device = createDeviceChecks({ promptApi: noNano, textReader });
    const onProgress = vi.fn();
    await device.downloadTextReader(onProgress);
    expect(textReader.download).toHaveBeenCalledWith(onProgress, undefined);
  });

  it("uses the cloud reader on a device with Nano whose download was skipped", async () => {
    const device = createDeviceChecks({
      promptApi: createFakePromptApi({ needsDownload: true }),
      voiceModel: createFakeVoiceModel({ ready: true }),
      speech: createFakeSpeech({ status: "ready" }),
      textReader: reader(false),
      cloudReaderChosen: () => true,
    });
    await expect(device.promptApi()).resolves.toEqual({ kind: "cloud" });
    // The cloud reader's steps, and never Nano's download.
    await expect(device.missingSteps()).resolves.toEqual(["cloud-notice", "reader-download"]);
  });

  it("leaves a device with Nano exactly as it was", async () => {
    const textReader = reader(false);
    const device = createDeviceChecks({
      promptApi: createFakePromptApi({ needsDownload: true }),
      voiceModel: createFakeVoiceModel({ ready: true }),
      speech: createFakeSpeech({ status: "ready" }),
      textReader,
    });
    await expect(device.promptApi()).resolves.toEqual({ kind: "ok", downloading: false });
    await expect(device.missingSteps()).resolves.toEqual(["nano-download"]);
  });
});
