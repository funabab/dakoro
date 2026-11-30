import { VOICE_LOAD_OPTIONS } from "~/lib/device/voice-options";
import { keepPitch } from "./time-stretch";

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
  /** The voices the model can speak with. */
  readonly voices?: readonly string[];
  synth(text: string, options?: { voice?: string }): Promise<Float32Array>;
  /** Registers another voice from its file's bytes; `PhononTTS` has it. */
  addVoice?(name: string, source: ArrayBuffer): Promise<void>;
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
  /**
   * The model belongs to someone else (the app's shared voice model, which
   * the model loader loads and unloads): `unload()` then lets go of it
   * without disposing it.
   */
  sharedModel?: boolean;
  /** "Buddy's voice" (PRD 9.15): a name the model knows, or none for its default. */
  voice?: () => string | undefined;
  /**
   * "Voice speed" (PRD 9.15): how much faster (above 1) or slower Buddy
   * speaks; 1 is normal. The pitch does not change with it.
   */
  rate?: () => number;
}

/** How one `speak()` request should treat a line already playing or queued. */
export interface VoiceSpeakOptions {
  /**
   * Defaults to true: a repeated nudge is not restarted. A streamed reply
   * passes false, because two identical chunks are two things Buddy said.
   */
  dedupe?: boolean;
}

export interface SessionVoice {
  /** Prepare the fixed nudge lines before sharing; never rejects. */
  prepareNudgeLines(lines: readonly string[]): Promise<void>;
  /** Speak one line. A failed load or synthesis is quiet; a session goes on. */
  speak(text: string, options?: VoiceSpeakOptions): void;
  /**
   * A line that has already been spoken as streamed chunks (PRD 9.9). The
   * machine's usual `speak()` of the whole reply is then ignored once: the
   * voice has said those words, and saying them again would repeat the reply.
   */
  markSpoken(text: string): void;
  /** Fires when a line's audio starts, so captions can follow the voice. */
  onLineStart(listener: (text: string) => void): () => void;
  /** Fires when a line ends, was stopped, or could not be synthesised. */
  onLineEnd(listener: (text: string) => void): () => void;
  /** Stops the line playing and clears the queue; keeps the model loaded. */
  stop(): void;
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
  let streamedWhole: string | null = null;
  const queue: string[] = [];
  const prerendered = new Map<string, VoiceAudio>();
  const startListeners = new Set<(text: string) => void>();
  const endListeners = new Set<(text: string) => void>();

  function emitStart(text: string): void {
    for (const listener of startListeners) {
      try {
        listener(text);
      } catch {
        // A caption listener must never break the voice.
      }
    }
  }

  function emitEnd(text: string): void {
    for (const listener of endListeners) {
      try {
        listener(text);
      } catch {
        // A caption listener must never break the voice.
      }
    }
  }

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
    const wanted = options.voice?.();
    // A name the model doesn't have (a stale setting) falls back to the
    // model's default instead of failing every line.
    const voice = wanted && tts.voices?.includes(wanted) ? wanted : undefined;
    if (!voice) return { samples: await tts.synth(text), sampleRate: tts.sampleRate };
    try {
      return { samples: await tts.synth(text, { voice }), sampleRate: tts.sampleRate };
    } catch {
      // A chosen voice whose file can't be fetched (first use while offline)
      // must not silence Buddy: the model's own voice speaks the line.
      return { samples: await tts.synth(text), sampleRate: tts.sampleRate };
    }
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
    if (!audioContext || audio.samples.length === 0) {
      // No speakers or no audio: the line is over before it starts.
      emitEnd(text);
      return Promise.resolve();
    }
    stopCurrent();
    return new Promise((resolve) => {
      let settled = false;
      const done = (): void => {
        if (settled) return;
        settled = true;
        if (finishCurrent === done) finishCurrent = null;
        emitEnd(text);
        resolve();
      };
      try {
        // "Voice speed": the samples are stretched, so the pitch stays put.
        // The source's own `playbackRate` would move the pitch with it.
        const samples = keepPitch(audio.samples, audio.sampleRate, options.rate?.() ?? 1);
        const buffer = audioContext.createBuffer(1, samples.length, audio.sampleRate);
        buffer.copyToChannel(samples, 0);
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
        emitStart(text);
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
            // A line that never reaches audio still settles its caption.
            emitEnd(line);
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
    speak(text, options) {
      const line = normaliseLine(text);
      if (line.length === 0) return;
      if (streamedWhole !== null && line === streamedWhole) {
        // The reply was already spoken chunk by chunk (PRD 9.9); the whole
        // line the machine sends afterwards is the same words, not a new one.
        // Check this before the duplicate guard: when the voice is still busy
        // the last chunk may be queued, and settling it here would reveal the
        // caption before its audio starts.
        streamedWhole = null;
        return;
      }
      if (options?.dedupe !== false && (line === playing || queue.includes(line))) {
        // The word will not be said again, but a caption may be holding it
        // until its line settles: settle it now so captions never stick.
        emitEnd(line);
        return;
      }
      queue.push(line);
      void drain();
    },
    markSpoken(text) {
      const line = normaliseLine(text);
      streamedWhole = line.length > 0 ? line : null;
    },
    onLineStart(listener) {
      startListeners.add(listener);
      return () => startListeners.delete(listener);
    },
    onLineEnd(listener) {
      endListeners.add(listener);
      return () => endListeners.delete(listener);
    },
    stop() {
      generation += 1;
      queue.length = 0;
      streamedWhole = null;
      stopCurrent();
    },
    unload() {
      generation += 1;
      queue.length = 0;
      streamedWhole = null;
      stopCurrent();
      const loaded = model;
      model = null;
      loading = null;
      prerendered.clear();
      if (!options.sharedModel) {
        try {
          loaded?.dispose();
        } catch {
          // The worker is already gone.
        }
      }
      const audioContext = context;
      context = null;
      if (audioContext) void audioContext.close().catch(() => undefined);
    },
    isLoaded: () => model !== null,
  };
}
