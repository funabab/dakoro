import { useState } from "react";
import { NoticeDialog } from "../../shared/NoticeDialog";
import { useAppGate } from "../shell/AppGate";
import { setupReturn } from "../shell/setup-return";
import { BuddySetupStep } from "./BuddySetupStep";
import { CannotRunNanoStep } from "./CannotRunNanoStep";
import { CloudNoticeRows, CloudNoticeStep } from "./CloudNoticeStep";
import { ModelDownloadStep } from "./ModelDownloadStep";
import { frameDoneSteps, OnboardingSolo } from "./OnboardingFrame";
import { PromptApiMissingStep } from "./PromptApiMissingStep";
import { SpeechStep } from "./SpeechStep";
import { isOnboardingStepId } from "./steps";

/**
 * The onboarding step the URL names, when it is the one the gate says is
 * next; anything else draws nothing while the gate redirects.
 */
export function OnboardingStep({ step }: { step: string }) {
  // Sent here from Settings to set one thing up: the step stands alone.
  const solo = setupReturn() !== null;
  return (
    <OnboardingSolo.Provider value={solo}>
      <CurrentStep step={step} />
    </OnboardingSolo.Provider>
  );
}

function CurrentStep({ step }: { step: string }) {
  const gate = useAppGate();
  // Skipping Gemini Nano means the cloud reader, so its notice comes first.
  const [skippingNano, setSkippingNano] = useState(false);

  if (!isOnboardingStepId(step) || gate.step?.kind !== "onboarding" || gate.step.step !== step) {
    return null;
  }

  // The tracker ticks every step the gate no longer reports as missing, so a
  // step already passed reads as done. The tracker never ticks a step that
  // comes after the one being shown.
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
      return (
        <CloudNoticeStep
          chosen={gate.cloudReaderChosen}
          onAcknowledge={gate.acknowledgeCloudNotice}
        />
      );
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
        <>
          <ModelDownloadStep
            done={done}
            download={gate.device.downloadNano}
            downloading={gate.promptApi?.kind === "ok" && gate.promptApi.downloading}
            model="nano"
            onComplete={() => gate.completeStep("nano-download")}
            onSkip={() => setSkippingNano(true)}
          />
          <NoticeDialog
            cancel="Back"
            confirm="I understand, skip"
            isOpen={skippingNano}
            onConfirm={gate.skipNano}
            onOpenChange={setSkippingNano}
            title="Skip Gemini Nano?"
            wide
          >
            <p>
              Without Gemini Nano, Buddy checks your screen a different way. You can set Gemini Nano
              up later in Settings, under Models and storage.
            </p>
            <CloudNoticeRows />
          </NoticeDialog>
        </>
      );
    case "voice-download":
      return (
        <ModelDownloadStep
          done={done}
          download={gate.device.downloadVoiceModel}
          model="voice"
          onComplete={() => gate.completeStep("voice-download")}
          // A Skip is the same as turning "Buddy speaks aloud" off in
          // Settings: Buddy's words still show, and the step stays away
          // until that setting is turned on again.
          onSkip={() => {
            void gate.saveSettings({ speaksAloud: false }).catch((error: unknown) => {
              console.error("Dakoro couldn't save the choice to skip Buddy's voice.", error);
            });
            gate.completeStep("voice-download");
          }}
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
