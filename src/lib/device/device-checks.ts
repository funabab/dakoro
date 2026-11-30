import type {
  OnboardingChecks,
  OnboardingStepId,
  PromptApiStatus,
} from "~/features/onboarding/steps";
import { createTextReaderAdapter, type TextReaderAdapter } from "~/lib/ocr/download";
import { createPromptApiAdapter, type PromptApiAdapter, type PromptApiCheck } from "./prompt-api";
import { isCloudReaderChosen } from "./reader-choice";
import { createSpeechAdapter, type SpeechAdapter } from "./speech";
import { createVoiceModelAdapter, type VoiceModelAdapter } from "./voice";
import { setVoiceInputOff } from "./voice-input";

export interface DeviceCheckAdapters {
  promptApi?: PromptApiAdapter;
  voiceModel?: VoiceModelAdapter;
  speech?: SpeechAdapter;
  textReader?: TextReaderAdapter;
  /**
   * Whether the person skipped the Gemini Nano download in this browser and
   * so uses the cloud reader although the device could run Nano (PRD 9.1).
   */
  cloudReaderChosen?: () => boolean;
}

/**
 * Combine the device adapters into the checks the onboarding gate calls (PRD
 * 9.1). `buddy-setup` is deliberately never returned: the avatar and the name
 * Buddy uses are account data, not a property of the device, so whether that
 * optional step appears is the caller's decision.
 *
 * `missingSteps()` runs on every app open. It returns only the steps whose
 * device state has gone missing, in onboarding order.
 *
 * A browser without Gemini Nano (no Prompt API, or Chrome says the model
 * can't run) is never blocked, whichever browser it is (owner, 2026-11-30):
 * it reads the screen's text on the device and sends the redacted text to
 * the cloud (PRD 8.2). Its steps are the notice and the text reader's
 * download instead of Nano's. There is no browser check: what a browser
 * can't do (share the whole screen, open Buddy's window, hear speech) is
 * found out where it is used. The blocking step is left only for a check
 * that fails outright.
 */
export function createDeviceChecks(adapters: DeviceCheckAdapters = {}): OnboardingChecks {
  const promptApi = adapters.promptApi ?? createPromptApiAdapter();
  const voiceModel = adapters.voiceModel ?? createVoiceModelAdapter();
  const speech = adapters.speech ?? createSpeechAdapter();
  const textReader = adapters.textReader ?? createTextReaderAdapter();
  const cloudReaderChosen = adapters.cloudReaderChosen ?? isCloudReaderChosen;

  /**
   * Nano's own answer, or `cloud`: the fallback stands in for it anywhere,
   * and for a device with Nano whose owner skipped the download.
   */
  function withFallback(status: PromptApiStatus): PromptApiStatus {
    return status.kind === "ok" && !cloudReaderChosen() ? status : { kind: "cloud" };
  }

  return {
    async promptApi() {
      return withFallback((await promptApi.check()).status);
    },

    // The screens call these straight from a click, so Chrome's transient
    // activation is still live when a download or install starts (TECH-STACK
    // 7.2). Each adapter owns the error messages the screens show.
    downloadNano: (onProgress, signal) => promptApi.download(onProgress, signal),
    downloadTextReader: (onProgress, signal) => textReader.download(onProgress, signal),
    downloadVoiceModel: (onProgress, signal) => voiceModel.download(onProgress, signal),
    installSpeechPack: () => speech.install(),

    async missingSteps(): Promise<OnboardingStepId[]> {
      let check: PromptApiCheck;
      try {
        check = await promptApi.check();
      } catch {
        // The gate can't tell an unsupported browser from a failed check, so
        // show the blocking step instead of letting onboarding crash.
        return ["prompt-api"];
      }
      const status = withFallback(check.status);
      if (status.kind !== "ok" && status.kind !== "cloud") return ["prompt-api"];

      const steps: OnboardingStepId[] = [];
      if (status.kind === "cloud") {
        // The notice belongs to the person, not the browser: the gate takes
        // it out for an account that has acknowledged it here.
        steps.push("cloud-notice");
        let readerReady = false;
        try {
          readerReady = await textReader.isReady();
        } catch {
          readerReady = false;
        }
        if (!readerReady) steps.push("reader-download");
      } else if (check.needsDownload) {
        steps.push("nano-download");
      }

      let voiceReady = false;
      try {
        voiceReady = await voiceModel.isReady();
      } catch {
        // A failed cache read must not block onboarding; the voice step will
        // make the real download attempt and report its own failure.
        voiceReady = false;
      }
      if (!voiceReady) steps.push("voice-download");

      // Unsupported means the step is skipped and voice input is off (PRD
      // 9.1). Only a pack that can be installed asks for the step. Whether
      // the user chose Skip is the account's setting, not this device's, so
      // the gate leaves the step out for them (PRD 9.15); this check only
      // reports what the browser can do. A throwing check is treated like
      // unsupported: speech is optional, so it cannot block. The check also
      // settles the quality that the install and the recognition session use.
      try {
        const speechStatus = (await speech.check()).status;
        if (speechStatus === "missing") steps.push("speech");
        // `ready` is the only state in which the mic can work. A missing pack
        // stays off until the speech screen installs it and clears the flag.
        setVoiceInputOff(speechStatus !== "ready");
      } catch {
        // Leave the optional speech step out and keep voice input off.
        setVoiceInputOff(true);
      }

      return steps;
    },
  };
}
