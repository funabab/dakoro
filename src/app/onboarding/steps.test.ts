import { describe, expect, it } from "vitest";
import type { AuthState } from "../auth/auth-state";
import {
  appStepPath,
  appStepTarget,
  isOnboardingStepId,
  missingOnboardingSteps,
  ONBOARDING_STEP_ORDER,
  type OnboardingStepId,
  type PromptApiStatus,
  resolveAppStep,
} from "./steps";

const AUTH_STATES: AuthState[] = ["loading", "signed-out", "guest", "google"];

const PROMPT_STATES: PromptApiStatus[] = [
  { kind: "ok" },
  { kind: "unsupported" },
  { kind: "cannot-run", reasons: ["Not enough disk space"] },
];

// Missing-step sets cover every single step, the full set in both orders,
// duplicates, an empty list and the prompt-api id that the gate handles
// through its own status.
const MISSING: OnboardingStepId[][] = [
  [],
  ["prompt-api"],
  ["nano-download"],
  ["voice-download"],
  ["speech"],
  ["buddy-setup"],
  ["buddy-setup", "nano-download"],
  ["voice-download", "nano-download"],
  ["buddy-setup", "speech"],
  ["nano-download", "voice-download", "speech", "buddy-setup"],
  ["buddy-setup", "speech", "voice-download", "nano-download"],
  ["nano-download", "nano-download"],
];

function expectedStep(auth: AuthState, promptApi: PromptApiStatus, missing: OnboardingStepId[]) {
  if (auth === "loading") return { kind: "splash" };
  if (promptApi.kind !== "ok") return { kind: "onboarding", step: "prompt-api" };
  if (auth === "signed-out") return { kind: "sign-in" };
  const step = ONBOARDING_STEP_ORDER.find((id) => missing.includes(id));
  return step ? { kind: "onboarding", step } : { kind: "dashboard" };
}

describe("resolveAppStep", () => {
  it("covers every combination of auth, Prompt API and missing steps", () => {
    let cases = 0;
    for (const auth of AUTH_STATES) {
      for (const promptApi of PROMPT_STATES) {
        for (const missing of MISSING) {
          expect(resolveAppStep({ auth, promptApi, missing }), `${auth} ${promptApi.kind}`).toEqual(
            expectedStep(auth, promptApi, missing),
          );
          cases += 1;
        }
      }
    }
    expect(cases).toBe(AUTH_STATES.length * PROMPT_STATES.length * MISSING.length);
  });

  it("shows the splash while auth is still loading", () => {
    expect(
      resolveAppStep({ auth: "loading", promptApi: { kind: "unsupported" }, missing: [] }),
    ).toEqual({ kind: "splash" });
  });

  it("runs the Prompt API check before sign-in and onboarding", () => {
    for (const auth of ["signed-out", "guest", "google"] as const) {
      expect(resolveAppStep({ auth, promptApi: { kind: "unsupported" }, missing: [] })).toEqual({
        kind: "onboarding",
        step: "prompt-api",
      });
      expect(
        resolveAppStep({
          auth,
          promptApi: { kind: "cannot-run", reasons: ["No GPU"] },
          missing: ["nano-download"],
        }),
      ).toEqual({ kind: "onboarding", step: "prompt-api" });
    }
  });

  it("asks a signed-out user to sign in before any device step", () => {
    expect(
      resolveAppStep({
        auth: "signed-out",
        promptApi: { kind: "ok" },
        missing: ["nano-download", "speech"],
      }),
    ).toEqual({ kind: "sign-in" });
  });

  it("shows the first missing onboarding step in order", () => {
    expect(
      resolveAppStep({
        auth: "guest",
        promptApi: { kind: "ok" },
        missing: ["buddy-setup", "voice-download", "nano-download"],
      }),
    ).toEqual({ kind: "onboarding", step: "nano-download" });
    expect(
      resolveAppStep({
        auth: "google",
        promptApi: { kind: "ok" },
        missing: ["buddy-setup", "speech"],
      }),
    ).toEqual({ kind: "onboarding", step: "speech" });
  });

  it("reaches the dashboard only when nothing is missing", () => {
    for (const auth of ["guest", "google"] as const) {
      expect(resolveAppStep({ auth, promptApi: { kind: "ok" }, missing: [] })).toEqual({
        kind: "dashboard",
      });
      expect(resolveAppStep({ auth, promptApi: { kind: "ok" }, missing: ["prompt-api"] })).toEqual({
        kind: "dashboard",
      });
    }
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

describe("appStepTarget", () => {
  it("gives the router a typed destination for each step", () => {
    expect(appStepTarget({ kind: "splash" })).toBeNull();
    expect(appStepTarget({ kind: "sign-in" })).toEqual({ to: "/app/sign-in" });
    expect(appStepTarget({ kind: "dashboard" })).toEqual({ to: "/app/dashboard" });
    expect(appStepTarget({ kind: "onboarding", step: "speech" })).toEqual({
      to: "/app/onboarding/$step",
      params: { step: "speech" },
    });
  });

  it("agrees with appStepPath for every onboarding step", () => {
    for (const step of ["prompt-api", ...ONBOARDING_STEP_ORDER] as OnboardingStepId[]) {
      const target = appStepTarget({ kind: "onboarding", step });
      const path = appStepPath({ kind: "onboarding", step });
      expect(target).not.toBeNull();
      if (target?.to === "/app/onboarding/$step") {
        expect(path).toBe(`/app/onboarding/${target.params.step}`);
      }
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
