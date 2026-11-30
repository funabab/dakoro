import { beforeEach, describe, expect, it } from "vitest";
import { rememberFreshAwards, takeFreshAwards } from "./fresh";

describe("awards a session just celebrated", () => {
  beforeEach(() => sessionStorage.clear());

  it("are handed to Achievements once", () => {
    rememberFreshAwards(["first-anchor", "meet-buddy"]);
    expect(takeFreshAwards()).toEqual(["first-anchor", "meet-buddy"]);
    expect(takeFreshAwards()).toEqual([]);
  });

  it("add up across sessions without repeating an id", () => {
    rememberFreshAwards(["first-anchor"]);
    rememberFreshAwards(["first-anchor", "on-a-roll"]);
    expect(takeFreshAwards()).toEqual(["first-anchor", "on-a-roll"]);
  });

  it("ignores anything stored that is not a list of ids", () => {
    sessionStorage.setItem("dakoro-fresh-awards", '{"not":"a list"}');
    expect(takeFreshAwards()).toEqual([]);
    sessionStorage.setItem("dakoro-fresh-awards", "not json");
    expect(takeFreshAwards()).toEqual([]);
  });
});
