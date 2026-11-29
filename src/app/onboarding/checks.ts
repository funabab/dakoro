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
  "slowDownloadsHeld",
  "errorMidDownload",
  "speech-only",
  "speech-install-fails",
] as const;

export type FakeCheckScenario = (typeof FAKE_CHECK_SCENARIOS)[number];

export function isFakeCheckScenario(value: string): value is FakeCheckScenario {
  return (FAKE_CHECK_SCENARIOS as readonly string[]).includes(value);
}

const FAKE_CHECK_OPTIONS: Record<FakeCheckScenario, FakeDeviceChecksOptions> = {
  "all-ok": {},
  "no-prompt-api": { promptApi: { status: { kind: "unsupported" } } },
  "cannot-run": {
    // `availability()` gives no reason, so neither does the fake.
    promptApi: { status: { kind: "cannot-run", reasons: [] } },
  },
  "needs-nano": { promptApi: { needsDownload: true } },
  // Four reports, 600ms apart, so every phase (and its fades) stays observable
  // while someone clicks through by hand.
  slowDownloads: {
    promptApi: { needsDownload: true, download: { stepMs: 600 } },
    voiceModel: { ready: false, download: { stepMs: 600 } },
    speech: { status: "missing" },
  },
  // The same, with the first phase held until the page releases it, so a busy
  // Playwright run cannot race past `starting` between two polls.
  slowDownloadsHeld: {
    promptApi: { needsDownload: true, download: { stepMs: 600, holdAtStart: true } },
    voiceModel: { ready: false, download: { stepMs: 600 } },
    speech: { status: "missing" },
  },
  // The first download stops after two reports, for the error state's look.
  errorMidDownload: {
    promptApi: { needsDownload: true, download: { steps: [0.2, 0.4], errorAfter: 2 } },
    voiceModel: { ready: false, download: { steps: [0.3, 0.6], errorAfter: 2 } },
    speech: { status: "missing" },
  },
  // Only the speech pack is missing, so a reload can show whether a Skip is
  // remembered without the per-load fakes bringing the downloads back.
  "speech-only": {
    voiceModel: { ready: true },
    speech: { status: "missing" },
  },
  // The speech install fails, so the Try again / Skip state (and the Skip
  // decision it records) can be checked in a real browser.
  "speech-install-fails": {
    voiceModel: { ready: true },
    speech: { status: "missing", installError: new Error("fake install failed") },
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
