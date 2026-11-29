import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SAMPLE_AWARDS } from "../preview/sample-history";
import { AchievementsPage } from "./AchievementsPage";
import { AwardCarousel } from "./AwardCarousel";
import { AWARDS, awardById } from "./catalog";
import { nextStep, tierOf } from "./progress";

afterEach(cleanup);

describe("the award catalogue (PRD Appendix B)", () => {
  it("has the 12 one-off and 16 tiered awards of B.9", () => {
    expect(AWARDS).toHaveLength(28);
    expect(AWARDS.filter((award) => !award.tiers)).toHaveLength(12);
    expect(AWARDS.filter((award) => award.tiers)).toHaveLength(16);
    expect(new Set(AWARDS.map((award) => award.id)).size).toBe(28);
  });

  it("counts Badge Collector's diamond as all 27 others", () => {
    expect(awardById("badge-collector")?.tiers?.[3]).toBe(AWARDS.length - 1);
  });
});

describe("progress towards an award", () => {
  const anchored = awardById("anchored");
  if (!anchored) throw new Error("no Anchored");

  it("says what is left for the next tier", () => {
    const step = nextStep(anchored, { value: 61, reached: ["2026-09-08", "2026-10-14"] });
    expect(step).toMatchObject({ label: "61 of 100 sessions", left: "39 more for Gold" });
    expect(tierOf({ reached: ["2026-09-08", "2026-10-14"] })).toBe("silver");
  });

  it("counts towards bronze before anything is earned, and stops at diamond", () => {
    expect(nextStep(anchored, undefined)?.left).toBe("5 more for Bronze");
    expect(nextStep(anchored, { value: 600, reached: ["a", "b", "c", "d"] })).toBeUndefined();
  });

  it("counts a one-off award's steps", () => {
    const all = awardById("try-them-all");
    if (!all) throw new Error("no Try Them All");
    expect(nextStep(all, { value: 2 })?.label).toBe("2 of 3 modes");
    expect(nextStep(all, { value: 3, earned: "2026-09-20" })).toBeUndefined();
  });
});

describe("the achievements page (PRD 9.14)", () => {
  it("puts Getting started first and shows every award", () => {
    render(<AchievementsPage states={SAMPLE_AWARDS} />);
    expect(screen.getAllByRole("heading", { level: 2 })[0]?.textContent).toContain(
      "Getting started",
    );
    expect(
      screen.getAllByRole("button", { name: /earned|Bronze|Silver|Gold|Diamond/i }),
    ).toHaveLength(28);
  });

  it("shows a locked award greyed, with what's left to earn", () => {
    const { container } = render(<AchievementsPage states={{}} />);
    expect(container.querySelectorAll(".ach-figure[data-locked]")).toHaveLength(28);
    expect(screen.getByText("Complete your first session.")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: /Anchored, Not earned yet, 0 of 5 sessions/ }),
    ).toBeTruthy();
  });

  it("opens an award's tiers with the day each was reached", () => {
    render(<AchievementsPage initial="anchored" states={SAMPLE_AWARDS} />);
    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).toContain("Bronze");
    expect(dialog.textContent).toContain("5 sessions");
    expect(dialog.textContent).toContain("500 sessions");
  });

  it("marks awards that just arrived", () => {
    render(<AchievementsPage fresh={["on-a-roll"]} states={SAMPLE_AWARDS} />);
    expect(screen.getByRole("button", { name: /^New, On a Roll/ })).toBeTruthy();
  });
});

describe("the celebration dialog (owner, 2026-11-29)", () => {
  const three = [
    { id: "on-a-roll", tier: "silver", fact: "7 days in a row" },
    { id: "show-up", tier: "bronze", fact: "10 check-in days" },
    { id: "safe-harbour", tier: "one-off", fact: "Signed in with Google" },
  ] as const;

  it("is one dialog that steps through several awards and ends on Done", () => {
    render(<AwardCarousel awards={three} isOpen onOpenChange={() => {}} />);
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.getByText("1 of 3")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Back" }).hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("2 of 3")).toBeTruthy();
    fireEvent.keyDown(screen.getByText("2 of 3"), { key: "ArrowRight" });
    expect(screen.getByText("3 of 3")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
    expect(screen.getByRole("button", { name: "Done" })).toBeTruthy();
    fireEvent.keyDown(screen.getByText("3 of 3"), { key: "ArrowLeft" });
    expect(screen.getByText("2 of 3")).toBeTruthy();
  });

  it("shows a single award with only Done", () => {
    render(<AwardCarousel awards={three.slice(0, 1)} isOpen onOpenChange={() => {}} />);
    expect(screen.getByRole("heading", { name: "On a Roll" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
    expect(screen.queryByText("1 of 1")).toBeNull();
    expect(screen.getByRole("button", { name: "Done" })).toBeTruthy();
  });
});
