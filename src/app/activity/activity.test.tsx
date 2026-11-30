import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type ActivityItem,
  activityItem,
  awardActivity,
  extensionActivity,
  type ProgressSession,
  routineActivity,
  type StoredActivityEntry,
  sessionActivity,
} from "~/lib/progress";
import { makeSession } from "../../lib/progress/test-support";
import { ActivityPage } from "./ActivityPage";
import { dayLabel, groupByDay, matches, rowFor, timeLabel } from "./log";

afterEach(cleanup);

const TODAY = "2026-11-29";

function stored(
  draft:
    | ReturnType<typeof sessionActivity>
    | ReturnType<typeof extensionActivity>
    | ReturnType<typeof routineActivity>
    | ReturnType<typeof awardActivity>,
  at: number,
): StoredActivityEntry {
  return { ...draft, id: draft.id ?? `entry-${at}`, at } as StoredActivityEntry;
}

const session: ProgressSession = makeSession(Date.UTC(2026, 10, 28, 16, 17), {
  id: "s1",
  goal: "Draft the cover letter for the design role, then proofread it once out loud",
  durationMinutes: 25,
  extensionsMinutes: [10],
  mode: "focused",
  completionSource: "buddy",
  verdict: "done",
  summary:
    "Wrote the letter in the document, then read it through from the top. Two short detours.",
});

function item(draft: Parameters<typeof stored>[0], at: number): ActivityItem {
  return activityItem(stored(draft, at));
}

const completed = item(sessionActivity(session), Date.UTC(2026, 10, 28, 16, 52));
const extended = item(extensionActivity("s1", 10, "ext-1"), Date.UTC(2026, 10, 28, 16, 42));
const missed = item(
  routineActivity("routine-missed", {
    routineId: "r1",
    routineName: "Morning reading",
    occurrenceId: "occ-1",
    occurrenceAt: Date.UTC(2026, 10, 27, 7, 0),
    id: "missed-1",
  }),
  Date.UTC(2026, 10, 27, 7, 10),
);
const created = item(
  routineActivity("routine-created", {
    routineId: "r1",
    routineName: "Thesis writing",
    id: "created-1",
  }),
  Date.UTC(2026, 10, 29, 8, 15),
);
const award = item(awardActivity("anchored", "gold", "upgraded"), Date.UTC(2026, 10, 28, 16, 52));
const technicalSession = makeSession(Date.UTC(2026, 10, 29, 13, 0), {
  id: "s2",
  goal: "Edit the podcast intro",
  outcome: "technical-issue",
  technicalIssue: "Buddy's AI stopped responding and couldn't be restarted.",
  verdict: null,
  completionSource: null,
  durationMinutes: 15,
});
const technical = item(sessionActivity(technicalSession), Date.UTC(2026, 10, 29, 13, 8));

const summary = {
  today: TODAY,
  timeZone: "UTC",
  days: [
    { day: "2026-11-27", count: 0 },
    { day: "2026-11-28", count: 1 },
    { day: "2026-11-29", count: 2 },
  ],
  streak: 12,
  longestStreak: 19,
  doneToday: true,
} as const;

const base = {
  summary,
  status: "ready" as const,
  nextBefore: false,
  loadingMore: false,
  buddyAvatar: { kind: "eri" as const },
  onLoadEarlier: () => {},
  onRetry: () => {},
};

describe("the activity log's helpers", () => {
  it("names days in the user's own terms", () => {
    expect(dayLabel("2026-11-29", TODAY)).toBe("Today");
    expect(dayLabel("2026-11-28", TODAY)).toBe("Yesterday");
    expect(dayLabel("2026-11-27", TODAY)).toBe("Friday 27 November");
    expect(dayLabel("2025-12-31", "2026-01-02")).toBe("Wednesday 31 December 2025");
  });

  it("formats a time in the recorded zone", () => {
    expect(timeLabel(Date.UTC(2026, 10, 28, 16, 42), "UTC")).toBe("16:42");
    expect(timeLabel(Date.UTC(2026, 10, 28, 16, 42), "Asia/Tokyo")).toBe("01:42");
  });

  it("keeps the log's order when cutting it into days", () => {
    const groups = groupByDay(
      [
        rowFor(completed, session, "UTC"),
        rowFor(extended, session, "UTC"),
        rowFor(missed, undefined, "UTC"),
      ],
      "UTC",
    );
    expect(groups.map((group) => group.day)).toEqual(["2026-11-28", "2026-11-27"]);
    expect(groups[0]?.entries.map((entry) => entry.id)).toEqual([completed.id, extended.id]);
  });

  it("filters by kind", () => {
    expect(matches(completed, "sessions")).toBe(true);
    expect(matches(extended, "sessions")).toBe(true);
    expect(matches(missed, "routines")).toBe(true);
    expect(matches(award, "awards")).toBe(true);
    expect(matches(completed, "awards")).toBe(false);
  });

  it("writes the approved row for each kind", () => {
    expect(rowFor(completed, session, "UTC")).toMatchObject({
      title:
        "Completed “Draft the cover letter for the design role, then proofread it once out loud”",
      detail: "35 min · Buddy saw you finish",
      opens: "session",
    });
    expect(rowFor(extended, session, "UTC")).toMatchObject({
      title:
        "Extended “Draft the cover letter for the design role, then proofread it once out loud”",
      detail: "by 10 min",
    });
    expect(rowFor(missed, undefined, "UTC").title).toBe("You missed Morning reading");
    expect(rowFor(created, undefined, "UTC").title).toBe("You created the routine Thesis writing");
    expect(rowFor(award, undefined, "UTC")).toMatchObject({
      title: "Anchored went up to gold",
      detail: "Gold",
      opens: "award",
      awardId: "anchored",
    });
  });
});

describe("the activity page", () => {
  it("is Eri and one button when there is nothing yet", () => {
    render(<ActivityPage {...base} items={[]} sessions={[]} />);
    expect(screen.getByText("Nothing here yet")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start session" })).toBeTruthy();
  });

  it("shows a spinner while loading and a retry when the read failed", () => {
    const { rerender } = render(
      <ActivityPage {...base} items={[]} sessions={[]} status="loading" />,
    );
    expect(screen.getByText("Loading your activity…")).toBeTruthy();
    const onRetry = vi.fn();
    rerender(<ActivityPage {...base} items={[]} onRetry={onRetry} sessions={[]} status="error" />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalled();
  });

  it("groups rows by day and a day keeps its check-in square", () => {
    const log = [technical, created, completed, extended, missed, award].sort(
      (a, b) => b.at - a.at,
    );
    render(<ActivityPage {...base} items={log} sessions={[session, technicalSession]} />);
    expect(screen.getByRole("heading", { name: /Today/ })).toBeTruthy();
    expect(screen.getByRole("heading", { name: /Yesterday/ })).toBeTruthy();
    expect(screen.getByLabelText("2 completed")).toBeTruthy();
    expect(screen.getByText("12 day streak")).toBeTruthy();
  });

  it("filters the loaded log with the segmented control", () => {
    const log = [completed, extended, missed, created, award].sort((a, b) => b.at - a.at);
    render(<ActivityPage {...base} items={log} sessions={[session]} />);
    expect(screen.getByText(/Completed “/)).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Routines" }));
    expect(screen.queryByText(/Completed “/)).toBeNull();
    expect(screen.getByText("You missed Morning reading")).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Awards" }));
    expect(screen.getByText(/Anchored went up to gold/)).toBeTruthy();
  });

  it("asks for earlier entries below what is shown", () => {
    const onLoadEarlier = vi.fn();
    render(
      <ActivityPage
        {...base}
        items={[completed]}
        nextBefore
        onLoadEarlier={onLoadEarlier}
        sessions={[session]}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Show earlier" }));
    expect(onLoadEarlier).toHaveBeenCalledTimes(1);
  });

  it("opens a session's record without anything that is never stored", () => {
    render(<ActivityPage {...base} items={[completed, extended]} sessions={[session]} />);
    fireEvent.click(screen.getByText(/Completed “/));
    const dialog = screen.getByRole("dialog");
    const text = dialog.textContent ?? "";
    expect(text).toContain(session.goal);
    expect(text).toContain("When");
    expect(text).toContain("Yesterday");
    expect(text).toContain("This device");
    expect(text).toContain("Focused");
    expect(text).toContain("35 min: 25 planned, 10 more");
    expect(text).toContain("Buddy's verdict");
    expect(text).toContain(session.summary);
    expect(text).not.toMatch(/\bplan\b/i);
    expect(text).not.toMatch(/got in the way/i);
    expect(text).not.toMatch(/activity log/i);
    expect(text).not.toMatch(/nudge/i);
    expect(text).not.toMatch(/off-task|idle/i);
  });

  it("says what went wrong in a technical issue", () => {
    render(<ActivityPage {...base} items={[technical]} sessions={[technicalSession]} />);
    fireEvent.click(screen.getByText(/Technical issue in “/));
    const text = screen.getByRole("dialog").textContent ?? "";
    expect(text).toContain("What went wrong");
    expect(text).toContain("Buddy's AI stopped responding and couldn't be restarted.");
  });

  it("sends an award's row to the award", () => {
    const onOpenAward = vi.fn();
    render(<ActivityPage {...base} items={[award]} onOpenAward={onOpenAward} sessions={[]} />);
    fireEvent.click(screen.getByText("Anchored went up to gold"));
    expect(onOpenAward).toHaveBeenCalledWith("anchored");
  });

  it("shows an empty line when a filter leaves nothing", () => {
    render(<ActivityPage {...base} items={[completed]} sessions={[session]} />);
    fireEvent.click(screen.getByRole("radio", { name: "Routines" }));
    expect(screen.getByText("No routines yet")).toBeTruthy();
  });

  it("doesn't say there are no awards when earlier pages may hold some", () => {
    render(<ActivityPage {...base} items={[completed]} nextBefore sessions={[session]} />);
    fireEvent.click(screen.getByRole("radio", { name: "Awards" }));
    expect(screen.getByText("No awards in what's loaded yet")).toBeTruthy();
    expect(screen.getByText("Show earlier to keep looking through your log.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Show earlier" })).toBeTruthy();
  });

  it("says when earlier entries couldn't load", () => {
    render(
      <ActivityPage {...base} items={[completed]} loadMoreFailed nextBefore sessions={[session]} />,
    );
    expect(screen.getByRole("alert").textContent).toContain("Couldn't load earlier entries");
    expect(screen.getByRole("button", { name: "Show earlier" })).toBeTruthy();
  });
});
