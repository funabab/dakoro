import { afterEach, describe, expect, it } from "vitest";
import { setSetupReturn, setupReturn } from "./setup-return";

afterEach(() => {
  setSetupReturn(null);
});

describe("the way back from a setup step to Settings (PRD 9.15)", () => {
  it("is nowhere until Settings sends the person to a step", () => {
    expect(setupReturn()).toBeNull();
  });

  it("names the section they left, and is kept for the tab across a reload", () => {
    setSetupReturn("models");
    expect(setupReturn()).toBe("models");
    expect(window.sessionStorage.getItem("dakoro.setup-return")).toBe("models");
  });

  it("is forgotten once it has been used", () => {
    setSetupReturn("buddy");
    setSetupReturn(null);
    expect(setupReturn()).toBeNull();
    expect(window.sessionStorage.getItem("dakoro.setup-return")).toBeNull();
  });
});
