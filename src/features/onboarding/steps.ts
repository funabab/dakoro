/**
 * The app's screen order, in one place (owner decision 2026-11-29).
 *
 * 1. The Prompt API check runs first and silently. It only gets a screen when
 *    it fails (unsupported, or this device can't run Nano).
 * 2. Not signed in: the sign-in screen. Guest is a click, never automatic.
 * 3. Signed in: any missing onboarding steps, in the order below.
 * 4. Nothing missing: the dashboard.
 *
 * This order differs from PRD 9.1 (sign-in is no longer an onboarding step);
 * the orchestrator updates the PRD. Change the order here only.
 */
import type { AuthState } from "../auth/auth-state";

export type OnboardingStepId =
  | "prompt-api"
  | "cloud-notice"
  | "reader-download"
  | "nano-download"
  | "voice-download"
  | "speech"
  | "buddy-setup";

/** Buddy setup belongs to the account, not to the device checks (PRD 9.1 step 5). */
export const BUDDY_SETUP_STEP = "buddy-setup" as const satisfies OnboardingStepId;

/**
 * Whether this device can run Gemini Nano. `ok` means it can run the model;
 * it does not mean the model is downloaded. The download is a separate step,
 * `nano-download`, which `missingSteps()` reports. `downloading` means Chrome
 * already has that download running: a reload mid-download cannot re-attach
 * its monitor, so the screen asks for a click and calls the download again
 * instead of starting it on its own (TECH-STACK 7.2).
 *
 * `cloud` is any browser without Gemini Nano (no Prompt API, or Chrome
 * says the model can't run here). The app still works there: the screen's
 * text is read and redacted on the device and sent to the cloud (PRD 8.2).
 * `unsupported` and `cannot-run` are what the Prompt API adapter answers;
 * the device checks turn both into `cloud`, so no browser is blocked by
 * them (owner, 2026-11-30).
 */
export type PromptApiStatus =
  | { kind: "unsupported" }
  | { kind: "cannot-run"; reasons: string[] }
  | { kind: "cloud" }
  | { kind: "ok"; downloading: boolean };

/** Whether a device with this status gets past the first check. */
export function canRunApp(status: PromptApiStatus): boolean {
  return status.kind === "ok" || status.kind === "cloud";
}

/** One model download: 0–1 fractions, abortable when the screen unmounts. */
export type DeviceDownload = (
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
) => Promise<void>;

/**
 * The device actions the onboarding screens run (PRD 9.1 steps 2 to 4). They
 * live beside the checks so a screen can download or install straight from a
 * click (user activation matters) without knowing which adapter answers.
 */
export interface OnboardingDeviceActions {
  downloadNano: DeviceDownload;
  /** The on-device text reader, on a device without Gemini Nano. */
  downloadTextReader: DeviceDownload;
  downloadVoiceModel: DeviceDownload;
  /** Ask Chrome to install its on-device speech pack at the settled quality. */
  installSpeechPack(): Promise<boolean>;
}

/**
 * The device checks. The interface stays small so the gate never needs to know
 * which adapter answers. The real implementation is `createDeviceChecks()` in
 * `src/lib/device`, which `getOnboardingChecks()` returns; tests pass their own.
 */
export interface OnboardingChecks extends OnboardingDeviceActions {
  promptApi(): Promise<PromptApiStatus>;
  missingSteps(): Promise<OnboardingStepId[]>;
}

/**
 * Onboarding screens in order. `prompt-api` has no entry here because its
 * result arrives through `promptApi()` and is handled before everything else.
 */
export const ONBOARDING_STEP_ORDER = [
  // A device without Gemini Nano: the notice, then the text reader. A device
  // with Nano never has these two; a device without it never has the next.
  "cloud-notice",
  "reader-download",
  "nano-download",
  "voice-download",
  "speech",
  "buddy-setup",
] as const satisfies readonly OnboardingStepId[];

export type OnboardingScreenStep = (typeof ONBOARDING_STEP_ORDER)[number];

export type AppStep =
  | { kind: "splash" }
  | { kind: "sign-in" }
  | { kind: "onboarding"; step: OnboardingStepId }
  | { kind: "dashboard" };

export type AppStepPath = "/app/sign-in" | "/app/dashboard" | `/app/onboarding/${OnboardingStepId}`;

export interface GateInput {
  auth: AuthState;
  promptApi: PromptApiStatus;
  missing: OnboardingStepId[];
}

/**
 * Combines the device checks with the account record into the `missing` list
 * `resolveAppStep` consumes. Buddy setup is never taken from the device
 * checks, because it belongs to the account: it is missing unless
 * `users/{uid}` holds the name Buddy calls the user by and Buddy's look,
 * whatever the device reports.
 */
export function missingOnboardingSteps({
  deviceMissing,
  buddyConfigured,
}: {
  deviceMissing: readonly OnboardingStepId[];
  buddyConfigured: boolean;
}): OnboardingStepId[] {
  const device = deviceMissing.filter((step) => step !== BUDDY_SETUP_STEP);
  return buddyConfigured ? device : [...device, BUDDY_SETUP_STEP];
}

/**
 * The single decision point for which screen the app shows. Pure so every
 * combination is cheap to test and the order can change in one place.
 */
export function resolveAppStep({ auth, promptApi, missing }: GateInput): AppStep {
  // Auth is an input to every branch; the steady state is what matters.
  if (auth === "loading") return { kind: "splash" };

  // The Prompt API check runs first and silently, and blocks everything else.
  if (!canRunApp(promptApi)) return { kind: "onboarding", step: "prompt-api" };

  // Sign-in comes before the device setup steps (owner 2026-11-29).
  if (auth === "signed-out") return { kind: "sign-in" };

  const step = ONBOARDING_STEP_ORDER.find((id) => missing.includes(id));
  return step ? { kind: "onboarding", step } : { kind: "dashboard" };
}

/** The URL that shows a resolved step, or null while the splash is up. */
export function appStepPath(step: AppStep): AppStepPath | null {
  switch (step.kind) {
    case "splash":
      return null;
    case "sign-in":
      return "/app/sign-in";
    case "dashboard":
      return "/app/dashboard";
    case "onboarding":
      return `/app/onboarding/${step.step}`;
  }
}

/**
 * A resolved screen path in the router's typed form. Onboarding needs the
 * parameter form: a URL string with the step already filled in doesn't match
 * the `/app/onboarding/$step` route type. Takes the path rather than the
 * `AppStep` object so navigation effects can depend on a stable string.
 */
export type AppStepTarget =
  | { to: "/app/sign-in" }
  | { to: "/app/dashboard" }
  | { to: "/app/onboarding/$step"; params: { step: OnboardingStepId } };

export function appPathTarget(path: AppStepPath): AppStepTarget {
  switch (path) {
    case "/app/sign-in":
      return { to: "/app/sign-in" };
    case "/app/dashboard":
      return { to: "/app/dashboard" };
    default: {
      const step = path.slice("/app/onboarding/".length);
      if (!isOnboardingStepId(step)) throw new Error(`Unknown app path: ${path}`);
      return { to: "/app/onboarding/$step", params: { step } };
    }
  }
}

export function isOnboardingStepId(value: string): value is OnboardingStepId {
  return (
    value === "prompt-api" ||
    value === "cloud-notice" ||
    value === "reader-download" ||
    value === "nano-download" ||
    value === "voice-download" ||
    value === "speech" ||
    value === "buddy-setup"
  );
}
