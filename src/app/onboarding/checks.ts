import type { OnboardingChecks } from "./steps";

/**
 * Development and test scenarios, selected with `?fakeChecks=` on /app.
 * They match the states the real device checks will report.
 */
export const FAKE_CHECK_SCENARIOS = [
  "all-ok",
  "no-prompt-api",
  "cannot-run",
  "needs-nano",
] as const;

export type FakeCheckScenario = (typeof FAKE_CHECK_SCENARIOS)[number];

export function isFakeCheckScenario(value: string): value is FakeCheckScenario {
  return (FAKE_CHECK_SCENARIOS as readonly string[]).includes(value);
}

/** A checks implementation whose answers never depend on the device. */
export function createFakeChecks(scenario: FakeCheckScenario): OnboardingChecks {
  const promptApi = (): ReturnType<OnboardingChecks["promptApi"]> => {
    switch (scenario) {
      case "no-prompt-api":
        return Promise.resolve({ kind: "unsupported" });
      case "cannot-run":
        return Promise.resolve({
          kind: "cannot-run",
          reasons: ["Not enough disk space", "Not enough available memory"],
        });
      case "all-ok":
      case "needs-nano":
        return Promise.resolve({ kind: "ok" });
    }
  };

  const missingSteps = (): ReturnType<OnboardingChecks["missingSteps"]> =>
    Promise.resolve(scenario === "needs-nano" ? ["nano-download"] : []);

  return { promptApi, missingSteps };
}

/** Reads `?fakeChecks=` from a query string (`?…` or `…`); null if absent or unknown. */
export function fakeCheckScenarioFromSearch(search: string): FakeCheckScenario | null {
  const value = new URLSearchParams(search).get("fakeChecks");
  return value && isFakeCheckScenario(value) ? value : null;
}

/**
 * TEMPORARY while the real device checks are built in `src/lib/device/`:
 * until that module lands, the app reports "nothing missing" so the gate can
 * be exercised end to end. The parallel work replaces this placeholder with
 * an implementation of `OnboardingChecks`.
 */
const placeholderChecks: OnboardingChecks = {
  promptApi: async () => ({ kind: "ok" }),
  missingSteps: async () => [],
};

/**
 * The checks the app runs. In development only, `?fakeChecks=` swaps in a
 * deterministic scenario (`all-ok`, `no-prompt-api`, `cannot-run`,
 * `needs-nano`); production always uses the device checks.
 */
export function getOnboardingChecks(search = window.location.search): OnboardingChecks {
  if (import.meta.env.DEV) {
    const scenario = fakeCheckScenarioFromSearch(search);
    if (scenario) return createFakeChecks(scenario);
  }
  return placeholderChecks;
}
