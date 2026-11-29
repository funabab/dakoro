import type { OnboardingChecks, OnboardingStepId } from "~/app/onboarding/steps";
import { createPromptApiAdapter, type PromptApiAdapter, type PromptApiCheck } from "./prompt-api";
import { createSpeechAdapter, type SpeechAdapter } from "./speech";
import { createVoiceModelAdapter, type VoiceModelAdapter } from "./voice";
import { isVoiceInputSkipped, setVoiceInputOff } from "./voice-input";

export interface DeviceCheckAdapters {
  promptApi?: PromptApiAdapter;
  voiceModel?: VoiceModelAdapter;
  speech?: SpeechAdapter;
}

/**
 * Combine the device adapters into the checks the onboarding gate calls (PRD
 * 9.1). `buddy-setup` is deliberately never returned: the avatar and the name
 * Buddy uses are account data, not a property of the device, so whether that
 * optional step appears is the caller's decision.
 *
 * `missingSteps()` runs on every app open. It returns only the steps whose
 * device state has gone missing, in onboarding order. When the Prompt API is
 * missing or the device cannot run Nano, that is the one blocking step and the
 * rest are not worth checking.
 */
export function createDeviceChecks(adapters: DeviceCheckAdapters = {}): OnboardingChecks {
  const promptApi = adapters.promptApi ?? createPromptApiAdapter();
  const voiceModel = adapters.voiceModel ?? createVoiceModelAdapter();
  const speech = adapters.speech ?? createSpeechAdapter();

  return {
    async promptApi() {
      return (await promptApi.check()).status;
    },

    // The screens call these straight from a click, so Chrome's transient
    // activation is still live when a download or install starts (TECH-STACK
    // 7.2). Each adapter owns the error messages the screens show.
    downloadNano: (onProgress, signal) => promptApi.download(onProgress, signal),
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
      if (check.status.kind !== "ok") return ["prompt-api"];

      const steps: OnboardingStepId[] = [];
      if (check.needsDownload) steps.push("nano-download");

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
      // 9.1). Only a pack that can be installed asks for the step, and a user
      // who chose Skip keeps it away on every open: Skip turns voice input
      // off, so the step is not a missing state to nag about. A throwing
      // check is treated the same way: speech is optional, so it cannot block.
      // The check also settles the quality that the install and the
      // recognition session use.
      const skipped = isVoiceInputSkipped();
      try {
        const speechStatus = (await speech.check()).status;
        if (speechStatus === "missing" && !skipped) steps.push("speech");
        // `ready` is the only state in which the mic can work. A missing pack
        // stays off until the speech screen installs it and clears the flag.
        // A Skip keeps voice input off even if Chrome reports a ready pack,
        // and a probe never overwrites the user's own choice.
        setVoiceInputOff(speechStatus !== "ready" || skipped);
      } catch {
        // Leave the optional speech step out and keep voice input off.
        setVoiceInputOff(true);
      }

      return steps;
    },
  };
}
