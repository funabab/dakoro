/**
 * Chrome's on-device speech recognition (PRD 9.1 step 4 and 9.8). Dakoro never
 * uses server recognition, so every session must set `processLocally = true`
 * and fail rather than fall back. These helpers only check and install the
 * language pack; the recognition object itself belongs to the voice-input work.
 *
 * `quality` picks which on-device pack Chrome uses. `dictation` is MDN's level
 * for continuous, free-form speech from a single speaker, which is what Buddy
 * listens to; `command` (the spec's default) is for short fixed phrases and
 * `conversation` for several speakers in noise. Chrome does not offer every
 * quality on every device: Chrome 158 on macOS has the `command` pack
 * on-device but reports `dictation` as `unavailable` (TECH-STACK 14), so
 * requiring dictation would turn voice input off there. The check therefore
 * probes `dictation` first and falls back to `command`, returns the quality it
 * settled on, and `install()` and the recognition session must use that same
 * quality. The adapter exposes that quality so a screen can install straight
 * from its click without having to keep the `check()` result around.
 */
export type SpeechQuality = "command" | "dictation" | "conversation";

/** The qualities the probe tries, best first. `command` is the spec's default. */
const PROBE_QUALITIES = ["dictation", "command"] as const satisfies readonly SpeechQuality[];

export interface SpeechRecognitionOptions {
  readonly langs: readonly string[];
  readonly processLocally: boolean;
  readonly quality?: SpeechQuality;
}

/** The options one speech quality needs, shared by `available()`, `install()` and recognition. */
export function speechRecognitionOptions(quality: SpeechQuality): SpeechRecognitionOptions {
  return { langs: ["en-US"], processLocally: true, quality };
}

export type SpeechStatus = "unsupported" | "missing" | "ready";

export type SpeechAvailability = "unavailable" | "downloadable" | "downloading" | "available";

/**
 * Both answers from one quality probe. `quality` is the pack `install()` and
 * the recognition session must ask for; it is absent only when neither quality
 * is available on this device. Voice input can pass it to
 * `speechRecognitionOptions()` to build the session's options.
 */
export interface SpeechCheck {
  readonly status: SpeechStatus;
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

/** Nothing was checked, or the device has no pack: there is nothing to install. */
export const SPEECH_NOT_INSTALLABLE_MESSAGE =
  "This device has no on-device speech pack to install.";

export interface SpeechAdapter {
  /**
   * Probe the on-device pack and remember the quality for `install()` and the
   * recognition session. Returns `unsupported` when neither quality is
   * available, so onboarding skips the step and voice input stays off (PRD
   * 9.1, 9.8).
   */
  check(): Promise<SpeechCheck>;
  /**
   * The quality the last `check()` settled on, or undefined before a check or
   * when the device has no pack. The recognition session builds its options
   * from it with `speechRecognitionOptions()`.
   */
  quality(): SpeechQuality | undefined;
  /**
   * Install the pack at the settled quality. Without a check it probes first
   * and installs that quality, so a screen can install straight from its
   * click; with no pack it rejects with `SPEECH_NOT_INSTALLABLE_MESSAGE`.
   */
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
 * Probe on-device English recognition, preferring `dictation` and falling back
 * to `command`.
 *
 * Chrome 158 reports `unavailable` for the dictation pack while `command` is
 * downloadable, so dictation alone would turn voice input off on real devices
 * (TECH-STACK 7.2). Every quality is probed: a pack that is already `available`
 * wins, in preference order, because its voice input already works; only when
 * none is available does the first `downloadable`/`downloading` pack become
 * the step's job. A downloadable dictation pack therefore can't bring the step
 * back for a user whose command pack is ready. `missing` means a pack can be
 * installed, whether or not Chrome has started its download.
 *
 * Chrome hides whether a pack is already installed until this site has called
 * `install()` once, so a first visit can say `missing` even for an installed
 * pack. Calling `install()` then resolves quickly without downloading it again.
 * `unavailable` is not retried silently; a screen that offers it can call this
 * again from a "Check again" action.
 *
 * A throwing call is a policy or detached-document failure, not a missing
 * pack, so it is not retried with the other quality: the speech step is
 * optional and voice input is turned off instead of blocking onboarding.
 */
export async function speechCheck(
  environment: SpeechEnvironment = globalThis as SpeechEnvironment,
): Promise<SpeechCheck> {
  const speech = speechRecognitionFrom(environment);
  if (!speech) return { status: "unsupported" };

  try {
    let downloadable: SpeechQuality | undefined;
    for (const quality of PROBE_QUALITIES) {
      switch (await speech.available(speechRecognitionOptions(quality))) {
        case "available":
          return { status: "ready", quality };
        case "downloadable":
        case "downloading":
          // Keep this as the fallback and look for a pack that already works.
          downloadable ??= quality;
          break;
        default:
          // `unavailable`: this quality can't run on-device here, so try the
          // next one. Any other value is as good as unavailable.
          break;
      }
    }
    if (downloadable) return { status: "missing", quality: downloadable };
  } catch {
    return { status: "unsupported" };
  }

  return { status: "unsupported" };
}

/**
 * Ask Chrome to install its English on-device pack at the quality the check
 * settled on. Chrome may show its own prompt; a `NotAllowedError` means the
 * click's transient activation was gone. Resolves to whether the pack is
 * installed. Always installs for on-device use.
 */
export function installSpeechPack(
  quality: SpeechQuality,
  environment: SpeechEnvironment = globalThis as SpeechEnvironment,
): Promise<boolean> {
  const speech = speechRecognitionFrom(environment);
  if (!speech) {
    return Promise.reject(new Error("On-device speech recognition is not available."));
  }
  return speech.install(speechRecognitionOptions(quality));
}

/** The adapter shape `createDeviceChecks()` and the fakes share. */
export function createSpeechAdapter(
  environment: SpeechEnvironment = globalThis as SpeechEnvironment,
): SpeechAdapter {
  let quality: SpeechQuality | undefined;

  async function check(): Promise<SpeechCheck> {
    const result = await speechCheck(environment);
    quality = result.quality;
    return result;
  }

  return {
    check,
    quality: () => quality,
    async install() {
      // A screen may install straight from its click, so probe when nothing
      // has settled a quality yet. That path makes both probe calls first, so
      // the click's transient activation has to outlast them. The onboarding
      // screen has already been checked before it appears, so its Install
      // click goes straight to installSpeechPack() with no await in between.
      if (!quality) await check();
      if (!quality) throw new Error(SPEECH_NOT_INSTALLABLE_MESSAGE);
      return installSpeechPack(quality, environment);
    },
  };
}
