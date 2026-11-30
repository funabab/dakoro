import { describe, expect, it, vi } from "vitest";
import type { VoiceModelLike } from "~/lib/session/voice";
import { createSharedVoiceModel, withVoiceCatalog } from "./shared";
import { catalogVoiceUrl, VOICE_CATALOG, VOICE_CATALOG_COMMIT } from "./voice-catalog";

// The real model as it loads in the app: its repo ships one voice, "default".
// (The picker once showed only that, because every test stood in a model that
// already listed several voices.)
function realShapedModel() {
  const voices = ["default"];
  const model = {
    sampleRate: 24_000,
    get voices() {
      return [...voices];
    },
    synth: vi.fn(async (_text: string, _options?: { voice?: string }) => new Float32Array(8)),
    addVoice: vi.fn(async (name: string, _source: ArrayBuffer) => {
      voices.push(name);
    }),
    dispose: vi.fn(),
  };
  return model satisfies VoiceModelLike;
}

vi.mock("phonon-tts", () => ({
  PhononTTS: { load: vi.fn(async () => realShapedModel()) },
}));

describe("Buddy's voice catalog (PRD 9.15)", () => {
  it("names 37 English voices: 12 American, 13 British and 12 characters", () => {
    expect(VOICE_CATALOG).toHaveLength(37);
    expect(new Set(VOICE_CATALOG.map((voice) => voice.name)).size).toBe(37);
    expect(new Set(VOICE_CATALOG.map((voice) => voice.id)).size).toBe(37);
    const count = (group: string) => VOICE_CATALOG.filter((voice) => voice.group === group).length;
    expect([count("US"), count("UK"), count("Character")]).toEqual([12, 13, 12]);
  });

  it("pins every file to one commit of the public voices repo", () => {
    for (const voice of VOICE_CATALOG) {
      expect(voice.id).toMatch(/^[\w-]{16}$/);
      expect(catalogVoiceUrl(voice)).toBe(
        `https://huggingface.co/gradium/phonon-voices/resolve/${VOICE_CATALOG_COMMIT}/voices/${voice.id}.safetensors`,
      );
    }
    expect(VOICE_CATALOG_COMMIT).toMatch(/^[0-9a-f]{40}$/);
  });

  it("uses names the settings and the rules accept (1 to 64 characters)", () => {
    for (const voice of VOICE_CATALOG) {
      expect(voice.name.length).toBeGreaterThan(0);
      expect(voice.name.trim()).toBe(voice.name);
      expect(voice.name.length).toBeLessThanOrEqual(64);
    }
  });
});

describe("the voice model the app loads", () => {
  it("offers the default and all 37 catalog voices, though the model ships one", async () => {
    const shared = createSharedVoiceModel({ isReady: async () => true });
    const model = await shared.load();
    expect(model.voices).toHaveLength(38);
    expect(model.voices?.[0]).toBe("default");
    expect(shared.voices()).toEqual(model.voices);
    for (const voice of VOICE_CATALOG) expect(model.voices).toContain(voice.name);
  });

  it("fetches a voice the first time it speaks, and only then", async () => {
    const raw = realShapedModel();
    const fetchFile = vi.fn(async () => new ArrayBuffer(4));
    const model = withVoiceCatalog(raw, { fetchFile });

    await model.synth("Hello.");
    await model.synth("Hello.", { voice: "default" });
    expect(fetchFile).not.toHaveBeenCalled();

    const zoey = VOICE_CATALOG.find((voice) => voice.name === "Zoey");
    expect(zoey).toBeDefined();
    await Promise.all([
      model.synth("Hi.", { voice: "Zoey" }),
      model.synth("Hi.", { voice: "Zoey" }),
    ]);
    await model.synth("Again.", { voice: "Zoey" });
    expect(fetchFile).toHaveBeenCalledTimes(1);
    expect(fetchFile).toHaveBeenCalledWith(catalogVoiceUrl(zoey as (typeof VOICE_CATALOG)[number]));
    expect(raw.addVoice).toHaveBeenCalledTimes(1);
    expect(raw.addVoice.mock.calls[0]?.[0]).toBe("Zoey");
    expect(raw.synth).toHaveBeenLastCalledWith("Again.", { voice: "Zoey" });
  });

  it("fails only that request when a voice can't be fetched, and tries again later", async () => {
    const raw = realShapedModel();
    const fetchFile = vi
      .fn<(url: string) => Promise<ArrayBuffer>>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(new ArrayBuffer(4));
    const model = withVoiceCatalog(raw, { fetchFile });

    await expect(model.synth("Hi.", { voice: "Freya" })).rejects.toThrow("offline");
    await expect(model.synth("Hi.")).resolves.toBeInstanceOf(Float32Array);
    await expect(model.synth("Hi.", { voice: "Freya" })).resolves.toBeInstanceOf(Float32Array);
    expect(fetchFile).toHaveBeenCalledTimes(2);
  });
});
