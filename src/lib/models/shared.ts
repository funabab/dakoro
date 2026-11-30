import { isVoiceModelReady } from "~/lib/device/voice";
import { VOICE_LOAD_OPTIONS } from "~/lib/device/voice-options";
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
  return PhononTTS.load({ ...VOICE_LOAD_OPTIONS });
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
