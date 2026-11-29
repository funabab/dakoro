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

/**
 * Whether this device can run Gemini Nano. `ok` means it can run the model;
 * it does not mean the model is downloaded. The download is a separate step,
 * `nano-download`, which `missingSteps()` reports.
 */
export type PromptApiStatus =
  | { kind: "unsupported" }
  | { kind: "cannot-run"; reasons: string[] }
  | { kind: "ok" };

export interface OnboardingChecks {
  promptApi(): Promise<PromptApiStatus>;
  missingSteps(): Promise<OnboardingStepId[]>;
}
