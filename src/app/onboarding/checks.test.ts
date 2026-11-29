import { describe, expect, it } from "vitest";
import {
  createFakeChecks,
  fakeCheckScenarioFromSearch,
  getOnboardingChecks,
  isFakeCheckScenario,
} from "./checks";

describe("fake onboarding checks", () => {
  it("reports everything ready for all-ok", async () => {
    const checks = createFakeChecks("all-ok");
    await expect(checks.promptApi()).resolves.toEqual({ kind: "ok", downloading: false });
    await expect(checks.missingSteps()).resolves.toEqual([]);
  });

  it("reports an unsupported browser as the blocking step", async () => {
    const checks = createFakeChecks("no-prompt-api");
    await expect(checks.promptApi()).resolves.toEqual({ kind: "unsupported" });
    await expect(checks.missingSteps()).resolves.toEqual(["prompt-api"]);
  });

  it("reports a device that can't run Nano, with no reason Chrome doesn't give", async () => {
    const checks = createFakeChecks("cannot-run");
    const status = await checks.promptApi();
    expect(status).toEqual({ kind: "cannot-run", reasons: [] });
    await expect(checks.missingSteps()).resolves.toEqual(["prompt-api"]);
  });

  it("reports the Nano download as missing", async () => {
    const checks = createFakeChecks("needs-nano");
    await expect(checks.promptApi()).resolves.toEqual({ kind: "ok", downloading: false });
    await expect(checks.missingSteps()).resolves.toEqual(["nano-download"]);
  });

  it("reports only the speech pack as missing", async () => {
    const checks = createFakeChecks("speech-only");
    await expect(checks.missingSteps()).resolves.toEqual(["speech"]);
  });

  it("runs the actions the screens use, so the fake flow really finishes", async () => {
    const checks = createFakeChecks("needs-nano");
    const seen: number[] = [];

    await checks.downloadNano((fraction) => seen.push(fraction));

    expect(seen.at(-1)).toBe(1);
    await expect(checks.missingSteps()).resolves.toEqual([]);
  });
});

describe("fakeCheckScenarioFromSearch", () => {
  it("reads a known scenario from a leading-question-mark query", () => {
    expect(fakeCheckScenarioFromSearch("?fakeChecks=needs-nano")).toBe("needs-nano");
    expect(fakeCheckScenarioFromSearch("fakeChecks=cannot-run")).toBe("cannot-run");
  });

  it("ignores absent, unknown and other parameters", () => {
    expect(fakeCheckScenarioFromSearch("")).toBeNull();
    expect(fakeCheckScenarioFromSearch("?fakeChecks=nope")).toBeNull();
    expect(fakeCheckScenarioFromSearch("?other=all-ok")).toBeNull();
  });

  it("recognises every scenario", () => {
    for (const scenario of [
      "all-ok",
      "no-prompt-api",
      "cannot-run",
      "needs-nano",
      "slowDownloads",
      "slowDownloadsHeld",
      "errorMidDownload",
      "speech-only",
      "speech-install-fails",
    ]) {
      expect(isFakeCheckScenario(scenario)).toBe(true);
    }
    expect(isFakeCheckScenario("all_ok")).toBe(false);
  });
});

describe("getOnboardingChecks", () => {
  it("uses the fake selected in development", async () => {
    const checks = getOnboardingChecks("?fakeChecks=no-prompt-api");
    await expect(checks.promptApi()).resolves.toEqual({ kind: "unsupported" });
  });

  it("uses the real device checks without a fake", async () => {
    const checks = getOnboardingChecks("");
    // jsdom has no LanguageModel, so the real check reports the blocking step.
    await expect(checks.promptApi()).resolves.toEqual({ kind: "unsupported" });
    await expect(checks.missingSteps()).resolves.toEqual(["prompt-api"]);
  });
});
