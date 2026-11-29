import { createFileRoute } from "@tanstack/react-router";
import { useAppGate } from "../app/gate/AppGate";
import { BuddySetupStep } from "../app/onboarding/BuddySetupStep";
import { ModelDownloadStep } from "../app/onboarding/ModelDownloadStep";
import { frameDoneSteps } from "../app/onboarding/OnboardingFrame";
import { PromptApiStep } from "../app/onboarding/PromptApiStep";
import { SpeechStep } from "../app/onboarding/SpeechStep";
import { isOnboardingStepId } from "../app/onboarding/steps";
import { VoiceDownloadStep } from "../app/onboarding/VoiceDownloadStep";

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
      return gate.promptApi && gate.promptApi.kind !== "ok" ? (
        <PromptApiStep onRetry={gate.retryChecks} status={gate.promptApi} />
      ) : null;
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
        <VoiceDownloadStep
          done={done}
          download={gate.device.downloadVoiceModel}
          onComplete={() => gate.completeStep("voice-download")}
        />
      );
    case "speech":
      return (
        <SpeechStep
          done={done}
          install={gate.device.installSpeechPack}
          onComplete={() => gate.completeStep("speech")}
        />
      );
    case "buddy-setup":
      return <BuddySetupStep done={done} onSave={gate.saveBuddy} />;
  }
}
