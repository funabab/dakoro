/**
 * Chrome's on-device speech recognition (PRD 9.1 step 4 and 9.8). Dakoro never
 * uses server recognition, so every session must set `processLocally = true`
 * and fail rather than fall back. These helpers only check and install the
 * language pack; the recognition object itself belongs to the voice-input work.
 *
 * `quality: "dictation"` is MDN's level for continuous, free-form speech from a
 * single speaker, which is what Buddy listens to. `command` (the default) is
 * for short fixed phrases and `conversation` for several speakers in noise.
 * `available()`, `install()` and the recognition session must all pass these
 * same options, or the check can pass while recognition asks for a different
 * pack.
 */
export const SPEECH_RECOGNITION_OPTIONS = {
  langs: ["en-US"],
  processLocally: true,
  quality: "dictation",
} as const;

export type SpeechStatus = "unsupported" | "missing" | "ready";

export type SpeechAvailability = "unavailable" | "downloadable" | "downloading" | "available";

export type SpeechQuality = "command" | "dictation" | "conversation";

export interface SpeechRecognitionOptions {
  readonly langs: readonly string[];
  readonly processLocally: boolean;
  readonly quality?: SpeechQuality;
}

export interface SpeechRecognitionStatic {
  available(options: SpeechRecognitionOptions): Promise<SpeechAvailability>;
  install(options: SpeechRecognitionOptions): Promise<boolean>;
}

/** The globals the check reads; injectable so tests and the fake work offline. */
export interface SpeechEnvironment {
  SpeechRecognition?: SpeechRecognitionStatic;
}

export interface SpeechAdapter {
  status(): Promise<SpeechStatus>;
  /** Install the pack. Must be called from a click: Chrome may prompt for the download. */
  install(): Promise<boolean>;
}

function speechRecognitionFrom(
  environment: SpeechEnvironment,
): SpeechRecognitionStatic | undefined {
  const speech = environment.SpeechRecognition;
  if (typeof speech?.available !== "function" || typeof speech.install !== "function") {
    return undefined;
  }
  return speech;
}

/**
 * `unsupported` means there is no on-device recognition at all, so onboarding
 * skips the step and voice input stays off (PRD 9.1, 9.8). `missing` means a
 * pack can be installed, whether or not Chrome has started.
 *
 * Chrome hides whether a pack is already installed until this site has called
 * `install()` once, so a first visit says `missing` even for an installed pack.
 * Calling `install()` then resolves quickly without downloading it again.
 * `unavailable` is not retried silently; a screen that offers it can call this
 * again from a "Check again" action.
 */
export async function speechStatus(
  environment: SpeechEnvironment = globalThis as SpeechEnvironment,
): Promise<SpeechStatus> {
  const speech = speechRecognitionFrom(environment);
  if (!speech) return "unsupported";

  try {
    switch (await speech.available(SPEECH_RECOGNITION_OPTIONS)) {
      case "available":
        return "ready";
      case "downloadable":
      case "downloading":
        return "missing";
      default:
        return "unsupported";
    }
  } catch {
    // A policy or detached document can make availability fail. The speech
    // step is optional, so voice input is turned off instead of blocking the
    // rest of onboarding.
    return "unsupported";
  }
}

/**
 * Ask Chrome to install its English on-device pack. Chrome may show its own
 * prompt; a `NotAllowedError` means the click's transient activation was gone.
 * Resolves to whether the pack is installed. Always installs for on-device use.
 */
export function installSpeechPack(
  environment: SpeechEnvironment = globalThis as SpeechEnvironment,
): Promise<boolean> {
  const speech = speechRecognitionFrom(environment);
  if (!speech) {
    return Promise.reject(new Error("On-device speech recognition is not available."));
  }
  return speech.install(SPEECH_RECOGNITION_OPTIONS);
}

/** The adapter shape `createDeviceChecks()` and the fakes share. */
export function createSpeechAdapter(
  environment: SpeechEnvironment = globalThis as SpeechEnvironment,
): SpeechAdapter {
  return {
    status: () => speechStatus(environment),
    install: () => installSpeechPack(environment),
  };
}
