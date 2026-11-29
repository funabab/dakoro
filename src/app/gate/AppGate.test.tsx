import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OnboardingChecks } from "../onboarding/steps";
import { AppGateProvider, useAppGate } from "./AppGate";

const auth = vi.hoisted(() => ({
  current: {
    state: "signed-out" as string,
    user: null,
    signInWithGoogle: vi.fn(),
    continueAsGuest: vi.fn(),
    signOutAccount: vi.fn(),
  },
}));

vi.mock("../auth/AuthProvider", () => ({ useAuth: () => auth.current }));

function Probe() {
  const gate = useAppGate();
  return (
    <div>
      <p data-testid="checks">{gate.checks.status}</p>
      <p data-testid="step">{gate.step ? JSON.stringify(gate.step) : "none"}</p>
      <button onClick={() => gate.completeStep("nano-download")} type="button">
        Complete nano
      </button>
      <button onClick={gate.retryChecks} type="button">
        Retry
      </button>
    </div>
  );
}

function checks(overrides: Partial<OnboardingChecks> = {}): OnboardingChecks {
  return {
    promptApi: async () => ({ kind: "ok" }),
    missingSteps: async () => [],
    ...overrides,
  };
}

beforeEach(() => {
  auth.current = {
    state: "signed-out",
    user: null,
    signInWithGoogle: vi.fn(),
    continueAsGuest: vi.fn(),
    signOutAccount: vi.fn(),
  };
});

afterEach(cleanup);

describe("AppGateProvider", () => {
  it("starts on the splash-equivalent state while the checks run", () => {
    render(
      <AppGateProvider checks={checks()}>
        <Probe />
      </AppGateProvider>,
    );
    expect(screen.getByTestId("step")).toHaveTextContent("none");
  });

  it("sends a signed-out user to sign-in once auth and checks resolve", async () => {
    render(
      <AppGateProvider checks={checks()}>
        <Probe />
      </AppGateProvider>,
    );

    await waitFor(() => expect(screen.getByTestId("step")).toHaveTextContent('{"kind":"sign-in"}'));
  });

  it("shows a missing step, then the dashboard after completing it", async () => {
    auth.current.state = "google";
    render(
      <AppGateProvider checks={checks({ missingSteps: async () => ["nano-download"] })}>
        <Probe />
      </AppGateProvider>,
    );

    await waitFor(() =>
      expect(screen.getByTestId("step")).toHaveTextContent(
        '{"kind":"onboarding","step":"nano-download"}',
      ),
    );

    act(() => screen.getByRole("button", { name: "Complete nano" }).click());

    await waitFor(() =>
      expect(screen.getByTestId("step")).toHaveTextContent('{"kind":"dashboard"}'),
    );
  });

  it("shows a check failure and retries on demand", async () => {
    const promptApi = vi
      .fn<OnboardingChecks["promptApi"]>()
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValue({ kind: "ok" });

    render(
      <AppGateProvider checks={checks({ promptApi })}>
        <Probe />
      </AppGateProvider>,
    );

    await waitFor(() => expect(screen.getByTestId("checks")).toHaveTextContent("error"));

    act(() => screen.getByRole("button", { name: "Retry" }).click());

    await waitFor(() => expect(screen.getByTestId("checks")).toHaveTextContent("ready"));
    expect(promptApi).toHaveBeenCalledTimes(2);
  });
});
