import type { SpeechQuality } from "~/lib/device/speech";

/**
 * The voice-input session for a conversation with Buddy (PRD 9.8,
 * TECH-STACK 7). It always sets `processLocally = true` and has no server
 * fallback. Only listening and level events reach the UI: interim words are
 * never shown, and the one result is the final transcript handed to Buddy.
 * Cancel discards it.
 *
 * Chrome ends recognition when the user stops talking, so `end` finishes the
 * turn. A 30 second cap (a developer setting) stops a long reply; Cancel
 * aborts and sends nothing.
 */

export type SpeechSessionError =
  | "unavailable"
  | "not-allowed"
  | "language-not-supported"
  | "failed";

export interface SpeechAlternativeLike {
  readonly transcript: string;
}

export interface SpeechResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechAlternativeLike;
}

export interface SpeechResultListLike {
  readonly length: number;
  [index: number]: SpeechResultLike;
}

export interface SpeechRecognitionEventLike {
  readonly resultIndex: number;
  readonly results: SpeechResultListLike;
}

export interface SpeechRecognitionErrorEventLike {
  readonly error: string;
  readonly message?: string;
}

export interface SpeechLevelEventLike {
  readonly level: number;
}

/** The parts of Chrome's `SpeechRecognition` the session uses. */
export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  processLocally?: boolean;
  quality?: SpeechQuality;
  start(): void;
  stop(): void;
  abort?(): void;
  onstart: ((event: Event) => void) | null;
  onend: ((event: Event) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onspeechstart?: ((event: Event) => void) | null;
  onspeechend?: ((event: Event) => void) | null;
  onaudiolevel?: ((event: SpeechLevelEventLike) => void) | null;
}

export interface SpeechRecognitionConstructorLike {
  new (): SpeechRecognitionLike;
}

export interface SpeechSessionHandlers {
  onListening(listening: boolean): void;
  /** 0 to 1. Chrome has no amplitude API, so 1 is speech and 0 is silence. */
  onLevel(level: number): void;
  /** The final transcript, sent to Buddy with no review step. */
  onResult(text: string): void;
  onError(error: SpeechSessionError): void;
}

export interface SessionSpeechOptions {
  /** The quality the onboarding check settled on; absent means no voice input. */
  quality?: SpeechQuality | (() => SpeechQuality | undefined);
  /** The spoken reply cap. Default 30 seconds (PRD 9.8, Appendix A). */
  limitSeconds?: number;
  /** A fake or a pre-configured recognizer. Defaults to Chrome's. */
  createRecognition?: (quality: SpeechQuality) => SpeechRecognitionLike | null;
}

export interface SpeechSession {
  start(handlers: SpeechSessionHandlers): void;
  /** Finish now and send the final transcript once Chrome ends. */
  stop(): void;
  /** Discard everything, including a final result that already arrived. */
  cancel(): void;
  dispose(): void;
  isListening(): boolean;
}

const DEFAULT_LIMIT_SECONDS = 30;

function browserRecognition(): SpeechRecognitionLike | null {
  const globals = globalThis as {
    SpeechRecognition?: SpeechRecognitionConstructorLike;
    webkitSpeechRecognition?: SpeechRecognitionConstructorLike;
  };
  const Speech = globals.SpeechRecognition ?? globals.webkitSpeechRecognition;
  return Speech ? new Speech() : null;
}

function qualityOf(options: SessionSpeechOptions): SpeechQuality | undefined {
  return typeof options.quality === "function" ? options.quality() : options.quality;
}

function mapError(error: string): SpeechSessionError | null {
  switch (error) {
    case "not-allowed":
    case "service-not-allowed":
      return "not-allowed";
    case "language-not-supported":
      return "language-not-supported";
    case "aborted":
    case "no-speech":
      // Not failures: cancel discards, and Chrome reports silence at the end
      // of an utterance as no-speech before `end`.
      return null;
    default:
      return "failed";
  }
}

function finalTranscript(finals: readonly string[]): string {
  return finals.join(" ").replace(/\s+/g, " ").trim().slice(0, 2000);
}

export function createSpeechSession(options: SessionSpeechOptions = {}): SpeechSession {
  const limitMs = Math.max(1, options.limitSeconds ?? DEFAULT_LIMIT_SECONDS) * 1000;

  let recognition: SpeechRecognitionLike | null = null;
  let handlers: SpeechSessionHandlers | null = null;
  let listening = false;
  let cancelled = false;
  let stopped = false;
  let finalized = false;
  let finals: string[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;

  function emitListening(next: boolean): void {
    if (listening === next) return;
    listening = next;
    handlers?.onListening(next);
  }

  function clearTimer(): void {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  }

  function finalize(): void {
    if (finalized) return;
    finalized = true;
    clearTimer();
    const text = finalTranscript(finals);
    const send = handlers;
    emitListening(false);
    handlers = null;
    const ended = recognition;
    recognition = null;
    if (ended) {
      ended.onstart = null;
      ended.onend = null;
      ended.onresult = null;
      ended.onerror = null;
      ended.onspeechstart = null;
      ended.onspeechend = null;
      ended.onaudiolevel = null;
    }
    if (!cancelled && text.length > 0) send?.onResult(text);
  }

  function fail(error: SpeechSessionError): void {
    handlers?.onError(error);
    finalize();
  }

  function stopSession(): void {
    if (!recognition || stopped) return;
    stopped = true;
    clearTimer();
    try {
      recognition.stop();
    } catch {
      finalize();
    }
  }

  return {
    start(nextHandlers) {
      if (recognition) return;
      const quality = qualityOf(options);
      if (!quality) {
        nextHandlers.onListening(false);
        nextHandlers.onError("unavailable");
        return;
      }

      handlers = nextHandlers;
      cancelled = false;
      stopped = false;
      finalized = false;
      finals = [];

      const created = options.createRecognition?.(quality) ?? browserRecognition();
      if (!created) {
        nextHandlers.onListening(false);
        nextHandlers.onError("unavailable");
        handlers = null;
        return;
      }

      recognition = created;
      created.processLocally = true;
      created.lang = "en-US";
      created.continuous = true;
      created.interimResults = true;
      created.maxAlternatives = 1;
      if ("quality" in created) created.quality = quality;

      created.onstart = () => emitListening(true);
      created.onresult = (event) => {
        for (let index = event.resultIndex; index < event.results.length; index += 1) {
          const result = event.results[index];
          if (!result?.isFinal) continue;
          const transcript = result[0]?.transcript ?? "";
          if (transcript.trim().length > 0) finals.push(transcript.trim());
        }
      };
      created.onspeechstart = () => handlers?.onLevel(1);
      created.onspeechend = () => handlers?.onLevel(0);
      if ("onaudiolevel" in created) {
        created.onaudiolevel = (event) => {
          const level = Number.isFinite(event.level) ? Math.min(1, Math.max(0, event.level)) : 0;
          handlers?.onLevel(level);
        };
      }
      created.onerror = (event) => {
        const error = mapError(event.error);
        if (error) fail(error);
      };
      created.onend = () => finalize();

      try {
        created.start();
      } catch {
        recognition = null;
        handlers = null;
        nextHandlers.onListening(false);
        nextHandlers.onError("failed");
        return;
      }
      // Chrome shows its permission prompt before onstart, so this keeps the
      // mic button responsive; a failure clears it again.
      emitListening(true);
      timer = setTimeout(stopSession, limitMs);
    },
    stop: stopSession,
    cancel() {
      if (!recognition) {
        emitListening(false);
        handlers = null;
        return;
      }
      cancelled = true;
      stopped = true;
      clearTimer();
      const ended = recognition;
      try {
        ended.abort?.();
      } catch {
        // abort can throw when recognition never started.
      }
      if (ended.abort === undefined) {
        try {
          ended.stop();
        } catch {
          // Already stopped.
        }
      }
      finalize();
    },
    dispose() {
      this.cancel();
      handlers = null;
    },
    isListening: () => listening,
  };
}
