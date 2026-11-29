import { VOICE_LOAD_OPTIONS } from "~/lib/device/voice-options";

/**
 * Buddy's voice in a session (PRD 9.6, 9.7, 9.9, TECH-STACK 7). Phonon runs in
 * its own worker on the CPU; the adapter keeps one model per session, speaks
 * one line at a time, and unloads the worker when the session ends.
 *
 * Nudge lines are synthesised before sharing starts, because once watching
 * begins the voice model must not be needed: the two fixed lines are already
 * audio when a nudge appears. A line that is already playing is not restarted,
 * so a repeated nudge never speaks twice.
 */

export interface VoiceAudio {
  readonly samples: Float32Array;
  readonly sampleRate: number;
}

/** The parts of `PhononTTS` the adapter uses. The real class fits. */
export interface VoiceModelLike {
  readonly sampleRate: number;
  synth(text: string): Promise<Float32Array>;
  dispose(): void;
}

export interface VoiceBufferLike {
  copyToChannel(samples: Float32Array, channelNumber?: number): void;
}

export interface VoiceSourceLike {
  buffer: VoiceBufferLike | null;
  connect(destination: unknown): void;
  start(when?: number): void;
  stop(when?: number): void;
  onended: (() => void) | null;
}

/** The parts of `AudioContext` the adapter uses. */
export interface VoiceAudioContextLike {
  readonly state?: string;
  readonly destination: unknown;
  resume(): Promise<void>;
  createBuffer(channels: number, length: number, sampleRate: number): VoiceBufferLike;
  createBufferSource(): VoiceSourceLike;
  close(): Promise<void>;
}

export interface SessionVoiceOptions {
  /** Defaults to `PhononTTS.load(VOICE_LOAD_OPTIONS)`, imported on demand. */
  load?: () => Promise<VoiceModelLike>;
  /** Defaults to `new AudioContext()`. Missing means silent. */
  createAudioContext?: () => VoiceAudioContextLike | null;
}

export interface SessionVoice {
  /** Prepare the fixed nudge lines before sharing; never rejects. */
  prepareNudgeLines(lines: readonly string[]): Promise<void>;
  /** Speak one line. A failed load or synthesis is quiet; a session goes on. */
  speak(text: string): void;
  unload(): void;
  isLoaded(): boolean;
}

async function defaultLoad(): Promise<VoiceModelLike> {
  const { PhononTTS } = await import("phonon-tts");
  return PhononTTS.load({ ...VOICE_LOAD_OPTIONS });
}

function defaultAudioContext(): VoiceAudioContextLike | null {
  const globals = globalThis as {
    AudioContext?: new () => VoiceAudioContextLike;
    webkitAudioContext?: new () => VoiceAudioContextLike;
  };
  const Audio = globals.AudioContext ?? globals.webkitAudioContext;
  return Audio ? new Audio() : null;
}

function normaliseLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export function createSessionVoice(options: SessionVoiceOptions = {}): SessionVoice {
  const load = options.load ?? defaultLoad;
  const createAudioContext = options.createAudioContext ?? defaultAudioContext;

  let model: VoiceModelLike | null = null;
  let loading: Promise<VoiceModelLike> | null = null;
  let context: VoiceAudioContextLike | null = null;
  let source: VoiceSourceLike | null = null;
  let playing: string | null = null;
  let finishCurrent: (() => void) | null = null;
  let draining = false;
  let generation = 0;
  const queue: string[] = [];
  const prerendered = new Map<string, VoiceAudio>();

  function ensureModel(): Promise<VoiceModelLike> {
    if (model) return Promise.resolve(model);
    loading ??= load()
      .then((loaded) => {
        model = loaded;
        return loaded;
      })
      .catch((error: unknown) => {
        loading = null;
        throw error;
      });
    return loading;
  }

  function ensureContext(): VoiceAudioContextLike | null {
    context ??= createAudioContext();
    return context;
  }

  async function synthesize(text: string): Promise<VoiceAudio> {
    const tts = await ensureModel();
    const samples = await tts.synth(text);
    return { samples, sampleRate: tts.sampleRate };
  }

  function stopCurrent(): void {
    if (source) {
      try {
        source.stop();
      } catch {
        // Already ended or never started.
      }
      source.onended = null;
      source = null;
    }
    playing = null;
    const finish = finishCurrent;
    finishCurrent = null;
    finish?.();
  }

  /**
   * Resolves when the line ends (or is stopped/unloaded), so the next queued
   * line starts only after this one. PRD 9.9 streams replies sentence by
   * sentence; cutting the current line would lose the previous sentence.
   */
  function play(audio: VoiceAudio, text: string): Promise<void> {
    const audioContext = ensureContext();
    if (!audioContext || audio.samples.length === 0) return Promise.resolve();
    stopCurrent();
    return new Promise((resolve) => {
      let settled = false;
      const done = (): void => {
        if (settled) return;
        settled = true;
        if (finishCurrent === done) finishCurrent = null;
        resolve();
      };
      try {
        const buffer = audioContext.createBuffer(1, audio.samples.length, audio.sampleRate);
        buffer.copyToChannel(audio.samples, 0);
        const next = audioContext.createBufferSource();
        next.buffer = buffer;
        next.connect(audioContext.destination);
        next.onended = () => {
          if (source === next) {
            source = null;
            playing = null;
          }
          done();
        };
        source = next;
        playing = text;
        finishCurrent = done;
        // The share click is the activation that lets audio start; a context
        // created later can still be suspended, so resume before starting.
        if (audioContext.state === "suspended") {
          void audioContext.resume().catch(() => undefined);
        }
        next.start();
      } catch {
        source = null;
        playing = null;
        done();
      }
    });
  }

  async function drain(): Promise<void> {
    if (draining) return;
    draining = true;
    const run = generation;
    try {
      while (queue.length > 0 && run === generation) {
        const line = queue.shift();
        if (!line) break;
        let audio = prerendered.get(line);
        if (!audio) {
          try {
            audio = await synthesize(line);
          } catch {
            continue;
          }
          if (run !== generation) return;
        }
        await play(audio, line);
      }
    } finally {
      draining = false;
      // A line queued during unload or while the last one was stopping still
      // gets its turn; `generation` already discards the old model's work.
      if (queue.length > 0) void drain();
    }
  }

  return {
    async prepareNudgeLines(lines) {
      const unique = [
        ...new Set(lines.map(normaliseLine).filter((line) => line.length > 0)),
      ].filter((line) => !prerendered.has(line));
      // One request at a time keeps the SDK queue honest; a failed line just
      // leaves that nudge silent instead of failing the session.
      for (const line of unique) {
        try {
          prerendered.set(line, await synthesize(line));
        } catch {
          // The voice model may not be ready yet; speak() retries on demand.
        }
      }
    },
    speak(text) {
      const line = normaliseLine(text);
      if (line.length === 0 || line === playing || queue.includes(line)) return;
      queue.push(line);
      void drain();
    },
    unload() {
      generation += 1;
      queue.length = 0;
      stopCurrent();
      const loaded = model;
      model = null;
      loading = null;
      prerendered.clear();
      try {
        loaded?.dispose();
      } catch {
        // The worker is already gone.
      }
      const audioContext = context;
      context = null;
      if (audioContext) void audioContext.close().catch(() => undefined);
    },
    isLoaded: () => model !== null,
  };
}
