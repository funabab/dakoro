/**
 * The onboarding steps and their device checks (PRD 9.1). The gate and the
 * screens are built against these names; the device adapters live in
 * `src/lib/device`.
 */
export type OnboardingStepId =
  | "prompt-api"
  | "nano-download"
  | "voice-download"
  | "speech"
  | "buddy-setup";

export type PromptApiStatus =
  | { kind: "unsupported" }
  | { kind: "cannot-run"; reasons: string[] }
  | { kind: "ok" };

export interface OnboardingChecks {
  promptApi(): Promise<PromptApiStatus>;
  missingSteps(): Promise<OnboardingStepId[]>;
}
