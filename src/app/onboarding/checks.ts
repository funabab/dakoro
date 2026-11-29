import { createDeviceChecks } from "~/lib/device/device-checks";
import { createFakeDeviceChecks, type FakeDeviceChecksOptions } from "~/lib/device/fakes";
import type { OnboardingChecks } from "./steps";

/**
 * Development and test scenarios, selected with `?fakeChecks=` on /app.
 * They match the states the real device checks report, through the same fakes
 * the screens and Playwright use.
 */
export const FAKE_CHECK_SCENARIOS = [
  "all-ok",
  "no-prompt-api",
  "cannot-run",
  "needs-nano",
  "slowDownloads",
] as const;

export type FakeCheckScenario = (typeof FAKE_CHECK_SCENARIOS)[number];

export function isFakeCheckScenario(value: string): value is FakeCheckScenario {
  return (FAKE_CHECK_SCENARIOS as readonly string[]).includes(value);
}

const FAKE_CHECK_OPTIONS: Record<FakeCheckScenario, FakeDeviceChecksOptions> = {
  "all-ok": {},
  "no-prompt-api": { promptApi: { status: { kind: "unsupported" } } },
  "cannot-run": {
    promptApi: {
      status: {
        kind: "cannot-run",
        reasons: ["Not enough disk space", "Not enough available memory"],
      },
    },
  },
  "needs-nano": { promptApi: { needsDownload: true } },
  // Playwright measures the download composition while it moves: four reports
  // a quarter apart, 250ms each, so every phase stays observable.
  slowDownloads: {
    promptApi: { needsDownload: true, download: { stepMs: 250 } },
    voiceModel: { ready: false, download: { stepMs: 250 } },
    speech: { status: "missing" },
  },
};

/** A checks implementation whose answers never depend on the device. */
export function createFakeChecks(scenario: FakeCheckScenario): OnboardingChecks {
  return createFakeDeviceChecks(FAKE_CHECK_OPTIONS[scenario]);
}

/** Reads `?fakeChecks=` from a query string (`?…` or `…`); null if absent or unknown. */
export function fakeCheckScenarioFromSearch(search: string): FakeCheckScenario | null {
  const value = new URLSearchParams(search).get("fakeChecks");
  return value && isFakeCheckScenario(value) ? value : null;
}

/**
 * The checks the app runs: the real device checks in production. In
 * development only, `?fakeChecks=` swaps in a deterministic scenario
 * (`all-ok`, `no-prompt-api`, `cannot-run`, `needs-nano`); `import.meta.env.DEV`
 * is false in a production build, so that path and its fakes are not reachable
 * there (and are dropped by the bundler). Playwright runs the dev server, so
 * the end-to-end specs use the same fakes.
 */
export function getOnboardingChecks(search = window.location.search): OnboardingChecks {
  if (import.meta.env.DEV) {
    const scenario = fakeCheckScenarioFromSearch(search);
    if (scenario) return createFakeChecks(scenario);
  }
  return createDeviceChecks();
}
