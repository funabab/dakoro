import { describe, expect, it } from "vitest";
import type { AuthState } from "../auth/auth-state";
import {
  type AppStep,
  appPathTarget,
  appStepPath,
  isOnboardingStepId,
  missingOnboardingSteps,
  ONBOARDING_STEP_ORDER,
  type OnboardingStepId,
  type PromptApiStatus,
  resolveAppStep,
} from "./steps";

interface ResolveCase {
  label: string;
  auth: AuthState;
  promptApi: PromptApiStatus;
  missing: OnboardingStepId[];
  expected: AppStep;
}

// Hand-written expectations, not a second copy of the gate logic: a shared
// mistake in the resolver has to disagree with these values to pass.
const RESOLVE_CASES: ResolveCase[] = [
  {
    label: "splash beats a failed prompt check while auth loads",
    auth: "loading",
    promptApi: { kind: "unsupported" },
    missing: ["nano-download"],
    expected: { kind: "splash" },
  },
  {
    label: "splash beats a clean prompt check while auth loads",
    auth: "loading",
    promptApi: { kind: "ok", downloading: false },
    missing: [],
    expected: { kind: "splash" },
  },
  {
    label: "signed out with a clean device sees sign-in",
    auth: "signed-out",
    promptApi: { kind: "ok", downloading: false },
    missing: [],
    expected: { kind: "sign-in" },
  },
  {
    label: "signed out with an unsupported prompt API sees the prompt screen",
    auth: "signed-out",
    promptApi: { kind: "unsupported" },
    missing: [],
    expected: { kind: "onboarding", step: "prompt-api" },
  },
  {
    label: "signed out on a device that cannot run Nano sees the prompt screen",
    auth: "signed-out",
    promptApi: { kind: "cannot-run", reasons: ["No GPU"] },
    missing: ["nano-download", "buddy-setup"],
    expected: { kind: "onboarding", step: "prompt-api" },
  },
  {
    label: "sign-in still comes before device steps",
    auth: "signed-out",
    promptApi: { kind: "ok", downloading: false },
    missing: ["nano-download", "buddy-setup"],
    expected: { kind: "sign-in" },
  },
  {
    label: "a guest with nothing missing reaches the dashboard",
    auth: "guest",
    promptApi: { kind: "ok", downloading: false },
    missing: [],
    expected: { kind: "dashboard" },
  },
  {
    label: "a guest missing the Nano step sees it",
    auth: "guest",
    promptApi: { kind: "ok", downloading: false },
    missing: ["nano-download"],
    expected: { kind: "onboarding", step: "nano-download" },
  },
  {
    label: "a guest missing the voice step sees it",
    auth: "guest",
    promptApi: { kind: "ok", downloading: false },
    missing: ["voice-download"],
    expected: { kind: "onboarding", step: "voice-download" },
  },
  {
    label: "a guest missing the speech step sees it",
    auth: "guest",
    promptApi: { kind: "ok", downloading: false },
    missing: ["speech"],
    expected: { kind: "onboarding", step: "speech" },
  },
  {
    label: "a guest missing Buddy setup sees it",
    auth: "guest",
    promptApi: { kind: "ok", downloading: false },
    missing: ["buddy-setup"],
    expected: { kind: "onboarding", step: "buddy-setup" },
  },
  {
    label: "the step order wins over the report order",
    auth: "guest",
    promptApi: { kind: "ok", downloading: false },
    missing: ["buddy-setup", "voice-download", "nano-download"],
    expected: { kind: "onboarding", step: "nano-download" },
  },
  {
    label: "the step order puts speech before Buddy",
    auth: "guest",
    promptApi: { kind: "ok", downloading: false },
    missing: ["buddy-setup", "speech"],
    expected: { kind: "onboarding", step: "speech" },
  },
  {
    label: "a full missing list starts at Nano",
    auth: "guest",
    promptApi: { kind: "ok", downloading: false },
    missing: ["nano-download", "voice-download", "speech", "buddy-setup"],
    expected: { kind: "onboarding", step: "nano-download" },
  },
  {
    label: "the reversed full list still starts at Nano",
    auth: "guest",
    promptApi: { kind: "ok", downloading: false },
    missing: ["buddy-setup", "speech", "voice-download", "nano-download"],
    expected: { kind: "onboarding", step: "nano-download" },
  },
  {
    label: "duplicate missing steps do not change the screen",
    auth: "guest",
    promptApi: { kind: "ok", downloading: false },
    missing: ["nano-download", "nano-download"],
    expected: { kind: "onboarding", step: "nano-download" },
  },
  {
    label: "prompt-api in the missing list is not an onboarding screen",
    auth: "guest",
    promptApi: { kind: "ok", downloading: false },
    missing: ["prompt-api"],
    expected: { kind: "dashboard" },
  },
  {
    label: "a Google user with nothing missing reaches the dashboard",
    auth: "google",
    promptApi: { kind: "ok", downloading: false },
    missing: [],
    expected: { kind: "dashboard" },
  },
  {
    label: "a Google user missing Buddy setup sees it",
    auth: "google",
    promptApi: { kind: "ok", downloading: false },
    missing: ["buddy-setup"],
    expected: { kind: "onboarding", step: "buddy-setup" },
  },
  {
    label: "a Google user missing speech and Buddy sees speech",
    auth: "google",
    promptApi: { kind: "ok", downloading: false },
    missing: ["buddy-setup", "speech"],
    expected: { kind: "onboarding", step: "speech" },
  },
  {
    label: "a Google user with an unsupported prompt API sees the prompt screen",
    auth: "google",
    promptApi: { kind: "unsupported" },
    missing: [],
    expected: { kind: "onboarding", step: "prompt-api" },
  },
  {
    label: "a Google user on a device that cannot run Nano sees the prompt screen",
    auth: "google",
    promptApi: { kind: "cannot-run", reasons: ["No GPU"] },
    missing: ["nano-download"],
    expected: { kind: "onboarding", step: "prompt-api" },
  },
];

describe("resolveAppStep", () => {
  it.each(RESOLVE_CASES)("$label", ({ auth, promptApi, missing, expected }) => {
    expect(resolveAppStep({ auth, promptApi, missing })).toEqual(expected);
  });
});

describe("missingOnboardingSteps", () => {
  it("adds Buddy setup unless the account has its fields", () => {
    expect(
      missingOnboardingSteps({ deviceMissing: ["nano-download"], buddyConfigured: false }),
    ).toEqual(["nano-download", "buddy-setup"]);
    expect(
      missingOnboardingSteps({ deviceMissing: ["nano-download"], buddyConfigured: true }),
    ).toEqual(["nano-download"]);
  });

  it("ignores Buddy setup reported by the device checks", () => {
    expect(
      missingOnboardingSteps({ deviceMissing: ["buddy-setup"], buddyConfigured: true }),
    ).toEqual([]);
    expect(
      missingOnboardingSteps({ deviceMissing: ["speech", "buddy-setup"], buddyConfigured: false }),
    ).toEqual(["speech", "buddy-setup"]);
  });
});

describe("appStepPath", () => {
  it("maps each resolved step to its screen", () => {
    expect(appStepPath({ kind: "splash" })).toBeNull();
    expect(appStepPath({ kind: "sign-in" })).toBe("/app/sign-in");
    expect(appStepPath({ kind: "dashboard" })).toBe("/app/dashboard");
    expect(appStepPath({ kind: "onboarding", step: "nano-download" })).toBe(
      "/app/onboarding/nano-download",
    );
    expect(appStepPath({ kind: "onboarding", step: "prompt-api" })).toBe(
      "/app/onboarding/prompt-api",
    );
  });
});

describe("appPathTarget", () => {
  it("gives the router a typed destination for each screen path", () => {
    expect(appPathTarget("/app/sign-in")).toEqual({ to: "/app/sign-in" });
    expect(appPathTarget("/app/dashboard")).toEqual({ to: "/app/dashboard" });
    expect(appPathTarget("/app/onboarding/speech")).toEqual({
      to: "/app/onboarding/$step",
      params: { step: "speech" },
    });
  });

  it("round-trips every onboarding step through appStepPath", () => {
    for (const step of ["prompt-api", ...ONBOARDING_STEP_ORDER] as OnboardingStepId[]) {
      const path = appStepPath({ kind: "onboarding", step });
      expect(path).not.toBeNull();
      if (!path || path === "/app/sign-in" || path === "/app/dashboard") continue;
      expect(appPathTarget(path)).toEqual({ to: "/app/onboarding/$step", params: { step } });
    }
  });
});

describe("isOnboardingStepId", () => {
  it("accepts only known steps", () => {
    for (const id of ["prompt-api", "nano-download", "voice-download", "speech", "buddy-setup"]) {
      expect(isOnboardingStepId(id)).toBe(true);
    }
    expect(isOnboardingStepId("dashboard")).toBe(false);
    expect(isOnboardingStepId("")).toBe(false);
  });
});

describe("a device without Gemini Nano", () => {
  const cloud = { kind: "cloud" } as const;

  it("signs in first, then the notice, then the text reader, then the shared steps", () => {
    expect(
      resolveAppStep({ auth: "signed-out", promptApi: cloud, missing: ["cloud-notice"] }),
    ).toEqual({
      kind: "sign-in",
    });
    expect(
      resolveAppStep({
        auth: "guest",
        promptApi: cloud,
        missing: ["buddy-setup", "voice-download", "reader-download", "cloud-notice"],
      }),
    ).toEqual({ kind: "onboarding", step: "cloud-notice" });
    expect(
      resolveAppStep({
        auth: "guest",
        promptApi: cloud,
        missing: ["voice-download", "reader-download"],
      }),
    ).toEqual({ kind: "onboarding", step: "reader-download" });
    expect(resolveAppStep({ auth: "guest", promptApi: cloud, missing: [] })).toEqual({
      kind: "dashboard",
    });
  });

  it("has a path for both new steps", () => {
    expect(isOnboardingStepId("cloud-notice")).toBe(true);
    expect(isOnboardingStepId("reader-download")).toBe(true);
    expect(appStepPath({ kind: "onboarding", step: "cloud-notice" })).toBe(
      "/app/onboarding/cloud-notice",
    );
  });
});
