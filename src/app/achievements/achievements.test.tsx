import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AWARDS, type AwardHistory, type AwardView } from "~/lib/progress";
import { AchievementsPage } from "./AchievementsPage";
import { nextStep } from "./progress";

afterEach(cleanup);

/** All 28 views as the engine returns them, with the given awards overridden. */
function views(overrides: Record<string, Partial<AwardView>> = {}): AwardView[] {
  return AWARDS.map((def) => ({
    id: def.id,
    title: def.title,
    set: def.set,
    tier: null,
    rank: 0,
    earned: false,
    progress: 0,
    target: def.tiers?.[0] ?? def.steps ?? 1,
    unit: def.unit ?? null,
    steps: def.steps ?? null,
    unseen: false,
    ...overrides[def.id],
  }));
}

const HISTORY: AwardHistory["items"] = [
  { awardId: "first-anchor", tier: null, day: "2026-08-04" },
  { awardId: "anchored", tier: "bronze", day: "2026-08-07" },
  { awardId: "anchored", tier: "silver", day: "2026-08-28" },
  { awardId: "anchored", tier: "gold", day: "2026-11-11" },
];

const earned = views({
  anchored: { tier: "gold", rank: 3, earned: true, progress: 134, target: 500 },
  "first-anchor": { earned: true, progress: 1, target: null },
  "locked-in": { progress: 3, target: 5 },
  "on-a-roll": { tier: "bronze", rank: 1, earned: true, progress: 12, target: 30 },
});

describe("progress towards an award", () => {
  it("says what is left for the next tier", () => {
    const view = earned.find((award) => award.id === "anchored");
    if (!view) throw new Error("no Anchored");
    const def = AWARDS.find((award) => award.id === "anchored");
    if (!def) throw new Error("no Anchored definition");
    expect(nextStep(view, def)).toMatchObject({
      label: "134 of 500 sessions",
      left: "366 more for Diamond",
      tier: "diamond",
    });
  });

  it("counts towards bronze before anything is earned, and stops at diamond", () => {
    const def = AWARDS.find((award) => award.id === "anchored");
    if (!def) throw new Error("no Anchored definition");
    const locked = views().find((award) => award.id === "anchored");
    if (!locked) throw new Error("no locked Anchored");
    expect(nextStep(locked, def)?.left).toBe("5 more for Bronze");
    const top = views({
      anchored: { tier: "diamond", rank: 4, earned: true, progress: 600, target: null },
    }).find((award) => award.id === "anchored");
    if (!top) throw new Error("no top Anchored");
    expect(nextStep(top, def)).toBeUndefined();
  });

  it("counts a one-off award's steps", () => {
    const def = AWARDS.find((award) => award.id === "try-them-all");
    if (!def) throw new Error("no Try Them All definition");
    const view = views({ "try-them-all": { progress: 2 } }).find(
      (award) => award.id === "try-them-all",
    );
    if (!view) throw new Error("no Try Them All");
    expect(nextStep(view, def)?.label).toBe("2 of 3 modes");
    const done = views({ "try-them-all": { progress: 3, earned: true, target: null } }).find(
      (award) => award.id === "try-them-all",
    );
    if (!done) throw new Error("no earned Try Them All");
    expect(nextStep(done, def)).toBeUndefined();
  });
});

describe("the achievements page (PRD 9.14)", () => {
  it("puts Getting started first and shows every award", () => {
    render(<AchievementsPage awards={views()} history={[]} onRetry={() => {}} status="ready" />);
    expect(screen.getAllByRole("heading", { level: 2 })[0]?.textContent).toContain(
      "Getting started",
    );
    expect(screen.getByRole("button", { name: /^First Anchor/ })).toBeTruthy();
    expect(
      screen.getAllByRole("button", { name: /Not earned yet|Bronze|Silver|Gold|Diamond/ }),
    ).toHaveLength(28);
    expect(screen.getByText(/of 28 earned/).textContent).toContain("0 of 28 earned");
  });

  it("shows a locked award greyed, with what's left to earn", () => {
    const { container } = render(
      <AchievementsPage awards={views()} history={[]} onRetry={() => {}} status="ready" />,
    );
    expect(container.querySelectorAll(".award-art[data-locked]")).toHaveLength(28);
    expect(screen.getByText("Complete your first session.")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: /Anchored, Not earned yet, 0 of 5 sessions/ }),
    ).toBeTruthy();
  });

  it("counts a locked award where it can be counted", () => {
    render(
      <AchievementsPage awards={earned} history={HISTORY} onRetry={() => {}} status="ready" />,
    );
    expect(
      screen.getByRole("button", { name: /Locked In, Not earned yet, 3 of 5 sessions/ }),
    ).toBeTruthy();
    expect(screen.getByText("3 of 5 sessions")).toBeTruthy();
  });

  it("shows an earned tiered award in its tier with the count to the next", () => {
    render(
      <AchievementsPage awards={earned} history={HISTORY} onRetry={() => {}} status="ready" />,
    );
    expect(
      screen.getByRole("button", { name: /Anchored, Gold, 134 of 500 sessions/ }),
    ).toBeTruthy();
    expect(screen.getByText("134 of 500 sessions")).toBeTruthy();
    expect(screen.getByText(/of 28 earned/).textContent).toContain("3 of 28 earned");
  });

  it("opens an award's tiers with the day each was reached", () => {
    render(
      <AchievementsPage
        awards={earned}
        history={HISTORY}
        initial="anchored"
        onRetry={() => {}}
        status="ready"
      />,
    );
    const dialog = screen.getByRole("dialog");
    const text = dialog.textContent ?? "";
    expect(text).toContain("Bronze");
    expect(text).toContain("5 sessions");
    expect(text).toContain("500 sessions");
    expect(text).toContain("7 Aug 2026");
    expect(text).toContain("28 Aug 2026");
    expect(text).toContain("11 Nov 2026");
    expect(text).toContain("366 more");
    expect(text).toContain("Complete sessions.");
    expect(screen.getByLabelText("Gold")).toBeTruthy();
  });

  it("marks skipped tiers reached on the day the award passed them", () => {
    render(
      <AchievementsPage
        awards={views({
          anchored: { tier: "gold", rank: 3, earned: true, progress: 134, target: 500 },
        })}
        history={[{ awardId: "anchored", tier: "gold", day: "2026-11-11" }]}
        initial="anchored"
        onRetry={() => {}}
        status="ready"
      />,
    );
    const rows = Array.from(document.querySelectorAll(".ach-ladder li"));
    expect(rows).toHaveLength(4);
    expect(rows.slice(0, 3).map((row) => row.hasAttribute("data-on"))).toEqual([true, true, true]);
    expect(rows[3]?.hasAttribute("data-on")).toBe(false);
    expect(rows[0]?.textContent).toContain("11 Nov 2026");
    expect(rows[1]?.textContent).toContain("11 Nov 2026");
    expect(document.querySelectorAll(".ach-ladder .award-art[data-locked]")).toHaveLength(1);
  });

  it("names the day a one-off award was earned", () => {
    render(
      <AchievementsPage
        awards={earned}
        history={HISTORY}
        initial="first-anchor"
        onRetry={() => {}}
        status="ready"
      />,
    );
    expect(screen.getByRole("dialog").textContent).toContain("Earned 4 Aug 2026");
  });

  it("takes a one-off award's state from the award when the log has no entry", () => {
    render(
      <AchievementsPage
        awards={earned}
        history={[]}
        initial="first-anchor"
        onRetry={() => {}}
        status="ready"
      />,
    );
    const text = screen.getByRole("dialog").textContent ?? "";
    expect(text).toContain("Earned");
    expect(text).not.toContain("Not earned yet");
  });

  it("clears a linked detail when it closes and returns focus to the title", async () => {
    const onAwardClosed = vi.fn();
    render(
      <AchievementsPage
        awards={earned}
        history={HISTORY}
        initial="anchored"
        onAwardClosed={onAwardClosed}
        onRetry={() => {}}
        status="ready"
      />,
    );
    fireEvent.click(screen.getByText("Close"));
    expect(onAwardClosed).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
    });
  });

  it("marks awards that just arrived", () => {
    render(
      <AchievementsPage
        awards={earned}
        fresh={["on-a-roll"]}
        history={HISTORY}
        onRetry={() => {}}
        status="ready"
      />,
    );
    expect(screen.getByRole("button", { name: /^New, On a Roll/ })).toBeTruthy();
    expect(screen.getByText("New")).toBeTruthy();
  });

  it("opens a locked award so what's left can still be read", () => {
    render(
      <AchievementsPage
        awards={views({ "locked-in": { progress: 3, target: 5 } })}
        history={[]}
        initial="locked-in"
        onRetry={() => {}}
        status="ready"
      />,
    );
    expect(screen.getByRole("dialog").textContent).toContain("3 of 5 sessions");
  });

  it("shows a retry when the read failed", () => {
    const onRetry = vi.fn();
    render(<AchievementsPage awards={[]} history={[]} onRetry={onRetry} status="error" />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalled();
  });

  it("shows a spinner while loading", () => {
    render(<AchievementsPage awards={[]} history={[]} onRetry={() => {}} status="loading" />);
    expect(screen.getByText("Loading your awards…")).toBeTruthy();
  });
});
