import { afterEach, describe, expect, it, vi } from "vitest";
import { createDeviceChecks } from "./device-checks";
import {
  createFakeDeviceChecks,
  createFakePromptApi,
  createFakeSpeech,
  createFakeVoiceModel,
} from "./fakes";
import type { PromptApiAdapter } from "./prompt-api";
import {
  isVoiceInputOff,
  isVoiceInputSkipped,
  setVoiceInputOff,
  skipVoiceInput,
  turnVoiceInputOn,
} from "./voice-input";

function checks(options: Parameters<typeof createFakeDeviceChecks>[0] = {}) {
  return createFakeDeviceChecks(options);
}

describe("createDeviceChecks", () => {
  it("passes the Prompt API status through", async () => {
    const promptApi = createFakePromptApi({
      status: { kind: "cannot-run", reasons: ["no disk"] },
    });
    const device = createDeviceChecks({ promptApi });
    await expect(device.promptApi()).resolves.toEqual({
      kind: "cannot-run",
      reasons: ["no disk"],
    });
  });

  it("returns only the blocking Prompt API step when it is unsupported", async () => {
    await expect(
      checks({ promptApi: { status: { kind: "unsupported" } } }).missingSteps(),
    ).resolves.toEqual(["prompt-api"]);
  });

  it("returns only the blocking Prompt API step when Nano cannot run", async () => {
    await expect(
      checks({ promptApi: { status: { kind: "cannot-run", reasons: [] } } }).missingSteps(),
    ).resolves.toEqual(["prompt-api"]);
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
    // jsdom has neither LanguageModel, Cache API nor SpeechRecognition.
    await expect(createDeviceChecks().missingSteps()).resolves.toEqual(["prompt-api"]);
  });
});

describe("the voice input flag", () => {
  afterEach(() => turnVoiceInputOn());

  it("turns voice input off when the browser has no on-device pack", async () => {
    setVoiceInputOff(false);
    await checks({ speech: { status: "unsupported" } }).missingSteps();
    expect(isVoiceInputOff()).toBe(true);
    // A probe finding no pack is not the user's own Skip.
    expect(isVoiceInputSkipped()).toBe(false);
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

  it("keeps the speech step away after the user skipped voice input", async () => {
    skipVoiceInput();

    await expect(checks({ speech: { status: "missing" } }).missingSteps()).resolves.not.toContain(
      "speech",
    );
    // Every app open runs the checks again; none may overwrite the choice.
    await expect(checks({ speech: { status: "missing" } }).missingSteps()).resolves.not.toContain(
      "speech",
    );

    expect(isVoiceInputSkipped()).toBe(true);
    expect(isVoiceInputOff()).toBe(true);
  });

  it("does not clear a Skip when Chrome reports a ready pack", async () => {
    skipVoiceInput();
    await checks({ speech: { status: "ready" } }).missingSteps();

    expect(isVoiceInputSkipped()).toBe(true);
    expect(isVoiceInputOff()).toBe(true);
  });

  it("brings the step back when Settings turns voice input on again", async () => {
    skipVoiceInput();
    turnVoiceInputOn();

    await expect(checks({ speech: { status: "missing" } }).missingSteps()).resolves.toContain(
      "speech",
    );
    expect(isVoiceInputSkipped()).toBe(false);
  });
});
