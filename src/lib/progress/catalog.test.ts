import { describe, expect, it } from "vitest";
import { AWARDS, awardById, nextTarget, tierForProgress } from "./catalog";
import { TIERS } from "./types";

/**
 * The catalog is the one approved list from PRD Appendix B. These ids and
 * thresholds were the contract with `design/onboarding-slice`'s UI catalog;
 * the two are merged now, so they must not drift from the awards the engine
 * writes or the badges the Achievements screen shows.
 */
describe("the approved achievements catalog", () => {
  it("has all 12 one-off and 16 tiered awards, in table order", () => {
    expect(AWARDS).toHaveLength(28);
    expect(AWARDS.filter((award) => award.tiers === undefined)).toHaveLength(12);
    expect(AWARDS.filter((award) => award.tiers !== undefined)).toHaveLength(16);
  });

  it("gives every award its approved how-to sentence", () => {
    for (const award of AWARDS) {
      expect(award.how.trim(), award.id).not.toBe("");
      expect(award.how.length, award.id).toBeLessThanOrEqual(120);
    }
    expect(awardById("anchored")?.how).toBe("Complete sessions.");
    expect(awardById("unbroken")?.how).toBe(
      "Complete a Focused or Locked in session of 25 minutes or more without a nudge.",
    );
  });

  it("keeps every id", () => {
    expect(AWARDS.map((award) => award.id)).toEqual([
      "first-anchor",
      "meet-buddy",
      "game-plan",
      "screen-time",
      "off-the-grid",
      "creature-of-habit",
      "safe-harbour",
      "try-them-all",
      "anchored",
      "deep-water",
      "buddy-noticed",
      "double-shift",
      "on-a-roll",
      "show-up",
      "weekend-warrior",
      "right-on-time",
      "never-miss",
      "routine-builder",
      "locked-in",
      "unbroken",
      "back-on-track",
      "second-wind",
      "hands-on",
      "early-bird",
      "night-owl",
      "long-haul",
      "marathon",
      "badge-collector",
    ]);
  });

  it.each([
    ["anchored", [5, 25, 100, 500]],
    ["deep-water", [5, 25, 100, 500]],
    ["buddy-noticed", [10, 50, 200, 500]],
    ["double-shift", [2, 3, 4, 5]],
    ["on-a-roll", [3, 7, 30, 100]],
    ["show-up", [10, 50, 150, 365]],
    ["weekend-warrior", [1, 4, 12, 26]],
    ["right-on-time", [5, 25, 100, 250]],
    ["never-miss", [5, 10, 25, 50]],
    ["routine-builder", [2, 3, 5, 8]],
    ["locked-in", [5, 25, 100, 250]],
    ["unbroken", [1, 10, 50, 100]],
    ["back-on-track", [5, 25, 100, 250]],
    ["second-wind", [1, 10, 50, 100]],
    ["hands-on", [5, 25, 100, 250]],
    ["badge-collector", [5, 15, 25, 27]],
  ])("%s keeps its thresholds", (id, tiers) => {
    expect(awardById(id)?.tiers).toEqual(tiers);
  });

  it("maps progress to the four tiers in order", () => {
    const anchored = awardById("anchored");
    if (!anchored) throw new Error("missing anchored");
    expect(tierForProgress(anchored, 0)).toBeNull();
    expect(tierForProgress(anchored, 5)).toBe(TIERS[0]);
    expect(tierForProgress(anchored, 24)).toBe(TIERS[0]);
    expect(tierForProgress(anchored, 25)).toBe(TIERS[1]);
    expect(tierForProgress(anchored, 500)).toBe(TIERS[3]);
    expect(tierForProgress(anchored, 5000)).toBe(TIERS[3]);
  });

  it("reports the next target for the progress bar", () => {
    const anchored = awardById("anchored");
    if (!anchored) throw new Error("missing anchored");
    expect(nextTarget(anchored, 0)).toBe(5);
    expect(nextTarget(anchored, 5)).toBe(25);
    expect(nextTarget(anchored, 500)).toBeNull();
    const tryThemAll = awardById("try-them-all");
    if (!tryThemAll) throw new Error("missing try-them-all");
    expect(nextTarget(tryThemAll, 2)).toBe(3);
    expect(nextTarget(tryThemAll, 3)).toBeNull();
  });
});
