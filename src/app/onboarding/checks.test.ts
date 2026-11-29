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
    await expect(checks.promptApi()).resolves.toEqual({ kind: "ok" });
    await expect(checks.missingSteps()).resolves.toEqual([]);
  });

  it("reports an unsupported browser", async () => {
    const checks = createFakeChecks("no-prompt-api");
    await expect(checks.promptApi()).resolves.toEqual({ kind: "unsupported" });
    await expect(checks.missingSteps()).resolves.toEqual([]);
  });

  it("reports a device that can't run Nano with Chrome's reasons", async () => {
    const checks = createFakeChecks("cannot-run");
    const status = await checks.promptApi();
    expect(status.kind).toBe("cannot-run");
    if (status.kind === "cannot-run") expect(status.reasons.length).toBeGreaterThan(0);
  });

  it("reports the Nano download as missing", async () => {
    const checks = createFakeChecks("needs-nano");
    await expect(checks.promptApi()).resolves.toEqual({ kind: "ok" });
    await expect(checks.missingSteps()).resolves.toEqual(["nano-download"]);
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
    for (const scenario of ["all-ok", "no-prompt-api", "cannot-run", "needs-nano"]) {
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

  it("falls back to the default checks without a fake", async () => {
    const checks = getOnboardingChecks("");
    await expect(checks.promptApi()).resolves.toEqual({ kind: "ok" });
    await expect(checks.missingSteps()).resolves.toEqual([]);
  });
});
