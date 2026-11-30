import { createFileRoute } from "@tanstack/react-router";
import { useAppGate } from "../app/gate/AppGate";
import { BuddySetupStep } from "../app/onboarding/BuddySetupStep";
import { CannotRunNanoStep } from "../app/onboarding/CannotRunNanoStep";
import { ModelDownloadStep } from "../app/onboarding/ModelDownloadStep";
import { frameDoneSteps } from "../app/onboarding/OnboardingFrame";
import { PromptApiMissingStep } from "../app/onboarding/PromptApiMissingStep";
import { SpeechStep } from "../app/onboarding/SpeechStep";
import { isOnboardingStepId } from "../app/onboarding/steps";

export const Route = createFileRoute("/app/onboarding/$step")({
  component: OnboardingRoute,
});

function OnboardingRoute() {
  const { step } = Route.useParams();
  const gate = useAppGate();

  if (!isOnboardingStepId(step) || gate.step?.kind !== "onboarding" || gate.step.step !== step) {
    return null;
  }

  // The tracker ticks every step the gate no longer reports as missing, so a
  // skipped step (voice already cached, speech unsupported) reads as done.
  const done = frameDoneSteps(gate.missing);

  switch (step) {
    case "prompt-api":
      if (!gate.promptApi || gate.promptApi.kind === "ok") return null;
      return gate.promptApi.kind === "unsupported" ? (
        <PromptApiMissingStep checking={gate.checking} onCheckAgain={gate.retryChecks} />
      ) : (
        <CannotRunNanoStep
          checking={gate.checking}
          onCheckAgain={gate.retryChecks}
          reasons={gate.promptApi.reasons}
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
