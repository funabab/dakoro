import { describe, expect, it } from "vitest";
import { prepareKeyNames, sliderSteps, toSessionSetup } from "./setup";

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

describe("toSessionSetup (PRD 9.4)", () => {
  const draft = {
    goal: "  Read one chapter ",
    where: "device",
    minutes: 25,
    mode: "focused",
  } as const;

  it("hands over the trimmed goal with the mode and key names on this device", () => {
    expect(toSessionSetup(draft, ["chapter"])).toEqual({
      goal: "Read one chapter",
      where: "device",
      minutes: 25,
      mode: "focused",
      keyNames: ["chapter"],
    });
  });

  it("drops the mode and key names for an offline session", () => {
    const setup = toSessionSetup({ ...draft, where: "offline" }, ["chapter"]);
    expect(setup.mode).toBeUndefined();
    expect(setup.keyNames).toEqual([]);
  });
});
