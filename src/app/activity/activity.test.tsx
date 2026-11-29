import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SAMPLE_LOG, SAMPLE_TODAY } from "../preview/sample-history";
import { ActivityPage } from "./ActivityPage";
import { dayLabel, groupByDay, matches, rowText } from "./log";

afterEach(cleanup);

const base = {
  today: SAMPLE_TODAY,
  streak: 12,
  doneToday: false,
  checkIns: [1, 2, 0],
  buddyAvatar: { kind: "eri" },
} as const;

describe("the activity log (PRD 9.12)", () => {
  it("names days in the user's own terms", () => {
    expect(dayLabel("2026-11-29", "2026-11-29")).toBe("Today");
    expect(dayLabel("2026-11-28", "2026-11-29")).toBe("Yesterday");
    expect(dayLabel("2026-11-27", "2026-11-29")).toBe("Friday 27 November");
    expect(dayLabel("2025-12-31", "2026-01-02")).toBe("Wednesday 31 December 2025");
  });

  it("keeps the log's order when cutting it into days", () => {
    const groups = groupByDay(SAMPLE_LOG);
    expect(groups[0]?.day).toBe(SAMPLE_TODAY);
    expect(groups.flatMap((group) => group.entries)).toEqual([...SAMPLE_LOG]);
  });

  it("has a row for every kind of entry", () => {
    const titles = SAMPLE_LOG.map((entry) => rowText(entry).title).join("\n");
    for (const start of [
      "Completed “",
      "Didn't finish “",
      "Interrupted “",
      "Technical issue in “",
      "Extended “",
      "You missed ",
      "Skipped ",
      "Created the routine ",
      "Changed the routine ",
      "Deleted the routine ",
      "Earned ",
      " went up to ",
    ]) {
      expect(titles).toContain(start);
    }
  });

  it("says who called a completed session", () => {
    const details = SAMPLE_LOG.map((entry) => rowText(entry).detail ?? "").join("\n");
    expect(details).toContain("Buddy saw you finish");
    expect(details).toContain("You confirmed it");
  });

  it("filters by kind", () => {
    const awards = SAMPLE_LOG.filter((entry) => matches(entry, "awards"));
    expect(awards.length).toBeGreaterThan(0);
    expect(awards.every((entry) => entry.kind === "award")).toBe(true);
  });
});

describe("the activity page", () => {
  it("shows a page at a time and adds earlier entries below", () => {
    render(<ActivityPage {...base} entries={SAMPLE_LOG} pageSize={10} />);
    const first = screen.getAllByRole("listitem").length;
    expect(first).toBe(10);
    fireEvent.click(screen.getByRole("button", { name: "Show earlier" }));
    expect(screen.getAllByRole("listitem").length).toBe(20);
  });

  it("opens a session's record without anything that is never stored", () => {
    render(<ActivityPage {...base} entries={SAMPLE_LOG} initialOpen="h-cover" />);
    const text = screen.getByRole("dialog").textContent ?? "";
    expect(text).toContain("Draft the cover letter for the design role");
    expect(text).toContain("35 min: 25 planned, 10 more");
    expect(text).toContain("Buddy's verdict");
    expect(text).not.toMatch(/plan\b|got in the way|activity log/i);
  });

  it("says what went wrong in a technical issue", () => {
    render(<ActivityPage {...base} entries={SAMPLE_LOG} initialOpen="h-tech" />);
    expect(screen.getByRole("dialog").textContent).toContain("What went wrong");
  });

  it("is Eri and one button when there is nothing yet", () => {
    render(<ActivityPage {...base} entries={[]} />);
    expect(screen.getByText("Nothing here yet")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start session" })).toBeTruthy();
  });
});
