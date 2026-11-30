import { useCallback, useEffect, useRef, useState } from "react";
import { appVoiceModel } from "~/lib/models/shared";
import { keepPitch } from "~/lib/session/time-stretch";
import type { VoiceModelLike } from "~/lib/session/voice";
import type { VoiceListState } from "./pickers";
import { DEFAULT_VOICE } from "./settings";

/** What Buddy says when a voice is tried out. */
export const VOICE_PREVIEW_LINE = "Hi, I'm Buddy. Ready when you are.";

interface PreviewContext {
  readonly destination: unknown;
  readonly state?: string;
  resume(): Promise<void>;
  createBuffer(
    channels: number,
    length: number,
    sampleRate: number,
  ): { copyToChannel(samples: Float32Array, channel?: number): void };
  createBufferSource(): {
    buffer: unknown;
    playbackRate?: { value: number };
    onended: (() => void) | null;
    connect(destination: unknown): void;
    start(): void;
    stop(): void;
  };
  close(): Promise<void>;
}

export interface VoicePickerDeps {
  /** Defaults to the app's shared voice model. */
  load?: () => Promise<VoiceModelLike>;
  /** Defaults to `new AudioContext()`; null means no speakers. */
  createAudioContext?: () => PreviewContext | null;
}

function defaultContext(): PreviewContext | null {
  const Audio = (globalThis as { AudioContext?: new () => PreviewContext }).AudioContext;
  return Audio ? new Audio() : null;
}

/**
 * The voice picker's data (PRD 9.15): the voices the Phonon model on this
 * computer can speak with, and a short preview of each. The list comes from
 * the app's shared model: the model's own default voice plus the 37 English
 * catalog voices (`lib/models/voice-catalog.ts`), each fetched the first time
 * it is previewed or chosen. The model is the app's shared
 * one, so opening the picker costs nothing when the loader already has it.
 *
 * `rate` is the voice speed, so a preview sounds the way Buddy will.
 */
export function useVoicePicker(rate: number, deps: VoicePickerDeps = {}) {
  const [list, setList] = useState<VoiceListState>({ status: "loading" });
  const [playing, setPlaying] = useState<string>();
  const load = deps.load ?? (() => appVoiceModel().load());
  const createAudioContext = deps.createAudioContext ?? defaultContext;
  const context = useRef<PreviewContext | null>(null);
  const source = useRef<{ stop(): void; onended: (() => void) | null } | null>(null);
  const turn = useRef(0);
  const live = useRef(true);
  const loader = useRef(load);
  loader.current = load;

  const stop = useCallback(() => {
    turn.current += 1;
    const current = source.current;
    source.current = null;
    if (current) {
      current.onended = null;
      try {
        current.stop();
      } catch {
        // Already ended.
      }
    }
    setPlaying(undefined);
  }, []);

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      stop();
      const audio = context.current;
      context.current = null;
      if (audio) void audio.close().catch(() => undefined);
    };
  }, [stop]);

  /** The picker opened: load the model and name its voices. */
  const want = useCallback(() => {
    setList((current) => (current.status === "ready" ? current : { status: "loading" }));
    loader.current().then(
      (model) => {
        if (!live.current) return;
        const named = [...(model.voices ?? [])];
        // The model's own default is always offered, first.
        const voices = named.includes(DEFAULT_VOICE) ? named : [DEFAULT_VOICE, ...named];
        setList({ status: "ready", voices });
      },
      () => {
        if (live.current) setList({ status: "missing" });
      },
    );
  }, []);

  /** Speak the preview line in a voice; a newer choice replaces it. */
  const preview = useCallback(
    (voice: string) => {
      stop();
      const mine = turn.current;
      setPlaying(voice);
      void (async () => {
        try {
          const model = await loader.current();
          const samples = await model.synth(
            VOICE_PREVIEW_LINE,
            voice === DEFAULT_VOICE ? undefined : { voice },
          );
          if (mine !== turn.current || !live.current) return;
          context.current ??= createAudioContext();
          const audio = context.current;
          if (!audio || samples.length === 0) {
            setPlaying(undefined);
            return;
          }
          if (audio.state === "suspended") void audio.resume().catch(() => undefined);
          // The same stretch a session uses, so the preview is what Buddy
          // will sound like: faster or slower, at the voice's own pitch.
          const paced = keepPitch(samples, model.sampleRate, rate);
          const buffer = audio.createBuffer(1, paced.length, model.sampleRate);
          buffer.copyToChannel(paced, 0);
          const next = audio.createBufferSource();
          next.buffer = buffer;
          next.connect(audio.destination);
          next.onended = () => {
            if (source.current === next) {
              source.current = null;
              setPlaying(undefined);
            }
          };
          source.current = next;
          next.start();
        } catch {
          // A preview that can't be made is quiet; the choice still works.
          if (mine === turn.current && live.current) setPlaying(undefined);
        }
      })();
    },
    [stop, rate, createAudioContext],
  );

  return { list, playing, want, preview, stop };
}
