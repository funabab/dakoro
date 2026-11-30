import { useAppGate } from "../shell/AppGate";
import { BuddySetupStep } from "./BuddySetupStep";
import { CannotRunNanoStep } from "./CannotRunNanoStep";
import { CloudNoticeStep } from "./CloudNoticeStep";
import { ModelDownloadStep } from "./ModelDownloadStep";
import { frameDoneSteps } from "./OnboardingFrame";
import { PromptApiMissingStep } from "./PromptApiMissingStep";
import { SpeechStep } from "./SpeechStep";
import { isOnboardingStepId } from "./steps";

/**
 * The onboarding step the URL names, when it is the one the gate says is
 * next; anything else draws nothing while the gate redirects.
 */
export function OnboardingStep({ step }: { step: string }) {
  const gate = useAppGate();

  if (!isOnboardingStepId(step) || gate.step?.kind !== "onboarding" || gate.step.step !== step) {
    return null;
  }

  // The tracker ticks every step the gate no longer reports as missing, so a
  // skipped step (voice already cached, speech unsupported) reads as done.
  const done = frameDoneSteps(gate.missing);

  switch (step) {
    case "prompt-api":
      if (!gate.promptApi) return null;
      if (gate.promptApi.kind === "ok" || gate.promptApi.kind === "cloud") return null;
      return gate.promptApi.kind === "unsupported" ? (
        <PromptApiMissingStep checking={gate.checking} onCheckAgain={gate.retryChecks} />
      ) : (
        <CannotRunNanoStep
          checking={gate.checking}
          onCheckAgain={gate.retryChecks}
          reasons={gate.promptApi.reasons}
        />
      );
    case "cloud-notice":
      return <CloudNoticeStep onAcknowledge={gate.acknowledgeCloudNotice} />;
    case "reader-download":
      return (
        <ModelDownloadStep
          done={done}
          download={gate.device.downloadTextReader}
          model="reader"
          onComplete={() => gate.completeStep("reader-download")}
        />
      );
    case "nano-download":
      return (
        <ModelDownloadStep
          done={done}
          download={gate.device.downloadNano}
          downloading={gate.promptApi?.kind === "ok" && gate.promptApi.downloading}
          model="nano"
          onComplete={() => gate.completeStep("nano-download")}
        />
      );
    case "voice-download":
      return (
        <ModelDownloadStep
          done={done}
          download={gate.device.downloadVoiceModel}
          model="voice"
          onComplete={() => gate.completeStep("voice-download")}
        />
      );
    case "speech":
      return (
        <SpeechStep
          done={done}
          install={gate.device.installSpeechPack}
          onChoice={(voiceInput) => {
            if (gate.settings.voiceInput === voiceInput) return;
            void gate.saveSettings({ voiceInput }).catch((error: unknown) => {
              console.error("Dakoro couldn't save the voice input choice.", error);
            });
          }}
          onComplete={() => gate.completeStep("speech")}
        />
      );
    case "buddy-setup":
      return <BuddySetupStep done={done} onSave={gate.saveBuddy} />;
  }
}
