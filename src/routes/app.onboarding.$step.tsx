import { createFileRoute } from "@tanstack/react-router";
import { useAppGate } from "../app/gate/AppGate";
import { BuddySetupStep } from "../app/onboarding/BuddySetupStep";
import { NanoDownloadStep } from "../app/onboarding/NanoDownloadStep";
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

  switch (step) {
    case "prompt-api":
      return gate.promptApi && gate.promptApi.kind !== "ok" ? (
        <PromptApiStep onRetry={gate.retryChecks} status={gate.promptApi} />
      ) : null;
    case "nano-download":
      return (
        <NanoDownloadStep
          download={gate.device.downloadNano}
          downloading={gate.promptApi?.kind === "ok" && gate.promptApi.downloading}
          onComplete={() => gate.completeStep("nano-download")}
        />
      );
    case "voice-download":
      return (
        <VoiceDownloadStep
          download={gate.device.downloadVoiceModel}
          onComplete={() => gate.completeStep("voice-download")}
        />
      );
    case "speech":
      return (
        <SpeechStep
          install={gate.device.installSpeechPack}
          onComplete={() => gate.completeStep("speech")}
        />
      );
    case "buddy-setup":
      return <BuddySetupStep onSave={gate.saveBuddy} />;
  }
}
