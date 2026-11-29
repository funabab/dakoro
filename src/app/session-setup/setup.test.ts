import { describe, expect, it } from "vitest";
import { prepareKeyNames, sliderSteps } from "./setup";

describe("sliderSteps (PRD 9.4)", () => {
  it("tops out at 60 when the maximum is higher", () => {
    expect(sliderSteps(180)).toEqual([5, 10, 15, 25, 30, 45, 60]);
  });

  it("stops at the maximum when it is lower than 60", () => {
    expect(sliderSteps(45)).toEqual([5, 10, 15, 25, 30, 45]);
    expect(sliderSteps(40)).toEqual([5, 10, 15, 25, 30, 40]);
  });
});

describe("prepareKeyNames (preview stand-in)", () => {
  it("pulls short phrases out of a goal", () => {
    expect(prepareKeyNames("Finish lesson 4 on the course page")).toEqual([
      "lesson 4",
      "course page",
    ]);
  });

  it("returns nothing for an empty goal", () => {
    expect(prepareKeyNames("  ")).toEqual([]);
  });
});
