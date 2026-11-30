import { cloudAi } from "~/lib/cloud-ai";
import { isVoiceModelReady } from "~/lib/device/voice";
import { VOICE_LOAD_OPTIONS } from "~/lib/device/voice-options";
import { type CatalogVoice, catalogVoiceUrl, VOICE_CATALOG } from "~/lib/models/voice-catalog";
import { createOcrEngine, type OcrEngine } from "~/lib/ocr/engine";
import { createCloudKeyNames } from "~/lib/session/cloud-text";
import { createNanoClient, type NanoClient } from "~/lib/session/nano";
import type { VoiceModelLike } from "~/lib/session/voice";

/**
 * The app's one Gemini Nano client and one voice model (TECH-STACK 7.1).
 *
 * Nano calls must go through a single queue, because each call destroys the
 * previous on-device session: the model loader, session setup's key names and
 * the session itself therefore share this client. The voice model is about
 * 66 MB in memory, so the loader, a session and the voice preview in Settings
 * share one instance instead of each starting their own worker.
 */
let nano: NanoClient | null = null;

export function appNano(): NanoClient {
  nano ??= createNanoClient();
  return nano;
}

/**
 * The app's one on-device text reader, for a device without Gemini Nano
 * (TECH-STACK 7.4). Its worker holds the models, so the model loader and the
 * session share this instance. Nothing is fetched until `load()`.
 */
let ocr: OcrEngine | null = null;

export function appOcr(): OcrEngine {
  ocr ??= createOcrEngine();
  return ocr;
}

/** The key names for a device without Gemini Nano: one cache for the page. */
let cloudKeyNames: ReturnType<typeof createCloudKeyNames> | null = null;

export function appCloudKeyNames(): ReturnType<typeof createCloudKeyNames> {
  cloudKeyNames ??= createCloudKeyNames(cloudAi);
  return cloudKeyNames;
}

export interface SharedVoiceModel {
  /** Loads the model once; later calls return the same instance. */
  load(): Promise<VoiceModelLike>;
  /** Stops the worker and frees the model; the next `load()` starts again. */
  unload(): void;
  isLoaded(): boolean;
  /** The voices the loaded model can speak with; empty until it is loaded. */
  voices(): readonly string[];
}

export interface SharedVoiceModelOptions {
  /** Defaults to `PhononTTS.load(VOICE_LOAD_OPTIONS)`, imported on demand. */
  load?: () => Promise<VoiceModelLike>;
  /** Defaults to the Cache API check onboarding uses (TECH-STACK 7.2). */
  isReady?: () => Promise<boolean>;
}

async function loadPhonon(): Promise<VoiceModelLike> {
  const { PhononTTS } = await import("phonon-tts");
  return withVoiceCatalog(await PhononTTS.load({ ...VOICE_LOAD_OPTIONS }));
}

/** Where fetched catalog voices are kept, so each is downloaded once. */
export const VOICE_FILES_CACHE = "dakoro-voices-v1";

async function fetchVoiceFile(url: string): Promise<ArrayBuffer> {
  const store = await globalThis.caches?.open(VOICE_FILES_CACHE).catch(() => undefined);
  const kept = await store?.match(url).catch(() => undefined);
  if (kept) return kept.arrayBuffer();
  const response = await fetch(url);
  if (!response.ok) throw new Error(`The voice file answered HTTP ${response.status}.`);
  await store?.put(url, response.clone()).catch(() => undefined);
  return response.arrayBuffer();
}

export interface VoiceCatalogOptions {
  catalog?: readonly CatalogVoice[];
  /** Defaults to a fetch that keeps the file in this browser's cache. */
  fetchFile?: (url: string) => Promise<ArrayBuffer>;
}

/**
 * The model with the whole voice catalog on offer (PRD 9.15). The model
 * itself knows only the voices its repo ships, which is `default`; this names
 * every catalog voice as well and registers one with the model the first
 * time it is asked to speak, so choosing a voice never costs a download for
 * the 36 others. A voice that fails to arrive fails that request only and is
 * tried again the next time.
 */
export function withVoiceCatalog(
  model: VoiceModelLike,
  options: VoiceCatalogOptions = {},
): VoiceModelLike {
  const catalog = options.catalog ?? VOICE_CATALOG;
  const fetchFile = options.fetchFile ?? fetchVoiceFile;
  const byName = new Map(catalog.map((voice) => [voice.name, voice]));
  const adding = new Map<string, Promise<void>>();

  function ensure(name: string): Promise<void> {
    const voice = byName.get(name);
    if (!voice || model.voices?.includes(name) || !model.addVoice) return Promise.resolve();
    let added = adding.get(name);
    if (!added) {
      added = fetchFile(catalogVoiceUrl(voice))
        .then((bytes) => model.addVoice?.(name, bytes))
        .catch((error: unknown) => {
          adding.delete(name);
          throw error;
        });
      adding.set(name, added);
    }
    return added;
  }

  return {
    get sampleRate() {
      return model.sampleRate;
    },
    get voices() {
      const own = model.voices ?? [];
      return [...own, ...catalog.map((voice) => voice.name).filter((name) => !own.includes(name))];
    },
    async synth(text, synthOptions) {
      if (synthOptions?.voice) await ensure(synthOptions.voice);
      return model.synth(text, synthOptions);
    },
    dispose: () => model.dispose(),
  };
}

export class VoiceModelMissingError extends Error {
  constructor() {
    super("Buddy's voice isn't downloaded in this browser.");
    this.name = "VoiceModelMissingError";
  }
}

export function createSharedVoiceModel(options: SharedVoiceModelOptions = {}): SharedVoiceModel {
  const load = options.load ?? loadPhonon;
  const isReady = options.isReady ?? (() => isVoiceModelReady());
  let model: VoiceModelLike | null = null;
  let loading: Promise<VoiceModelLike> | null = null;
  let generation = 0;

  return {
    load() {
      if (model) return Promise.resolve(model);
      const run = generation;
      loading ??= (async () => {
        // Loading a model that isn't cached would download about 66 MB
        // without asking. Onboarding owns that download (PRD 9.1), so a
        // missing model is a quiet failure here, never a surprise fetch.
        if (!(await isReady().catch(() => false))) throw new VoiceModelMissingError();
        const loaded = await load();
        if (run !== generation) {
          // Unloaded while it was loading: don't keep a worker nobody owns.
          try {
            loaded.dispose();
          } catch {
            // Already gone.
          }
          throw new Error("The voice model was unloaded while it was loading.");
        }
        model = loaded;
        return loaded;
      })().finally(() => {
        loading = null;
      });
      return loading;
    },
    unload() {
      generation += 1;
      const loaded = model;
      model = null;
      loading = null;
      try {
        loaded?.dispose();
      } catch {
        // The worker is already gone.
      }
    },
    isLoaded: () => model !== null,
    voices: () => model?.voices ?? [],
  };
}

let voice: SharedVoiceModel | null = null;

export function appVoiceModel(): SharedVoiceModel {
  voice ??= createSharedVoiceModel();
  return voice;
}
