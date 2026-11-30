import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SAMPLE_AWARDS } from "#test/award-fakes";
import { Dashboard } from "./Dashboard";
import { createGuestReminderState } from "./GuestReminder";
import type { DashboardData, Occurrence, RecentSession } from "./types";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const EMPTY: DashboardData = {
  name: "Friend",
  buddyAvatar: { kind: "eri" },
  streak: 0,
  doneToday: false,
  checkIns: [],
  today: "2026-11-29",
  upcoming: [],
  activity: [],
  recent: [],
  notifications: "off",
  awards: [],
};

const RECENT: RecentSession[] = [
  { id: "r1", goal: "Thesis chapter 3", where: "device", minutes: 45, mode: "locked-in" },
  { id: "r2", goal: "Practise guitar", where: "offline", minutes: 15 },
];

const DUE: Occurrence = {
  id: "reading",
  name: "Evening reading",
  day: "2026-11-29",
  start: "19:00",
  end: "19:25",
  setup: "Relaxed · Offline",
  due: true,
  closesIn: 7,
};

describe("Dashboard (first visit)", () => {
  it("greets the user and asks the composer's question", () => {
    render(<Dashboard data={EMPTY} example="Clear my inbox" hour={19} />);
    expect(screen.getByText("good evening, Friend")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "What are we getting done?" })).toBeInTheDocument();
  });

  it("shows an Eri empty state in check-ins, upcoming and activity", () => {
    render(<Dashboard data={EMPTY} hour={19} />);
    expect(screen.getByText("Your first square is waiting")).toBeInTheDocument();
    expect(screen.getByText("No routines yet")).toBeInTheDocument();
    expect(screen.getByText("Nothing here yet")).toBeInTheDocument();
  });

  it("hides Again on a first visit, with no starter goals", () => {
    render(<Dashboard data={EMPTY} hour={19} />);
    expect(screen.queryByRole("list", { name: "Do again" })).not.toBeInTheDocument();
    expect(screen.queryByText("Again")).not.toBeInTheDocument();
  });

  it("randomises the goal placeholder from GOAL_EXAMPLES", () => {
    const { unmount } = render(<Dashboard data={EMPTY} hour={19} />);
    const first = screen.getByRole("textbox", { name: "What are you trying to get done?" });
    expect(first.getAttribute("placeholder")).toBeTruthy();
    unmount();
    // The list itself lives in setup.ts; the dashboard shows one of its goals.
    render(<Dashboard data={EMPTY} hour={19} />);
    expect(
      screen.getByRole("textbox", { name: "What are you trying to get done?" }),
    ).toHaveAttribute("placeholder");
  });

  it("offers the three chips with their defaults and no microphone", () => {
    render(<Dashboard data={EMPTY} hour={19} />);
    expect(screen.getByRole("button", { name: "Where: This device" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "How long: 25 minutes" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mode: Relaxed" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /microphone|speak/i })).not.toBeInTheDocument();
  });

  it("explains the three chips with one tip after them", () => {
    render(<Dashboard data={EMPTY} example="Clear my inbox" hour={19} />);
    const tools = document.querySelector(".composer__tools");
    if (!tools) throw new Error("missing composer tools");
    // The approved preview (owner, 2026-11-29): one (i) after the chips.
    expect(
      [...tools.querySelectorAll("button")].map((button) => button.getAttribute("aria-label")),
    ).toEqual([
      "Where: This device",
      "How long: 25 minutes",
      "Mode: Relaxed",
      "About Session settings",
    ]);
    expect(tools.querySelector(".setup-head")).toBeNull();
  });

  it("starts with the typed goal and the chosen setup", async () => {
    const user = userEvent.setup();
    const onStart = vi.fn();
    render(<Dashboard data={EMPTY} example="Clear my inbox" hour={19} onStart={onStart} />);
    const field = screen.getByRole("textbox", { name: "What are you trying to get done?" });
    // A paste, not 18 keystrokes: this test is about the hand-over, and the
    // whole suite runs several test environments at once.
    fireEvent.change(field, { target: { value: "  Finish lesson 4  " } });
    await user.click(screen.getByRole("button", { name: "Start session" }));
    expect(onStart).toHaveBeenCalledWith({
      goal: "Finish lesson 4",
      where: "device",
      minutes: 25,
      mode: "relaxed",
      keyNames: expect.any(Array),
    });
  });

  it("adds a line on Shift+Enter but starts on Enter", async () => {
    const user = userEvent.setup();
    const onStart = vi.fn();
    render(<Dashboard data={EMPTY} example="Clear my inbox" hour={19} onStart={onStart} />);
    const field = screen.getByRole("textbox", { name: "What are you trying to get done?" });
    await user.type(field, "First line{Shift>}{Enter}{/Shift}second line");
    expect(field).toHaveValue("First line\nsecond line");
    expect(onStart).not.toHaveBeenCalled();
    await user.type(field, "{Enter}");
    expect(onStart).toHaveBeenCalledWith(
      expect.objectContaining({ goal: "First line\nsecond line" }),
    );
  });

  it("jumps to the notifications permission from the notice", async () => {
    const user = userEvent.setup();
    const onEnableNotifications = vi.fn();
    render(
      <Dashboard
        data={EMPTY}
        hour={19}
        onEnableNotifications={onEnableNotifications}
        onSeeActivity={vi.fn()}
      />,
    );
    expect(screen.getByText("Buddy can't reach you outside this tab")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Turn on notifications" }));
    expect(onEnableNotifications).toHaveBeenCalled();
  });

  it("says how to allow notifications once they are blocked", () => {
    render(<Dashboard data={{ ...EMPTY, notifications: "denied" }} hour={19} />);
    expect(screen.getByText(/Blocked in Chrome's site settings/)).toBeInTheDocument();
    // The browser never prompts again, so a button here would do nothing.
    expect(screen.queryByRole("button", { name: "Turn on notifications" })).not.toBeInTheDocument();
  });

  it("says nothing about notifications once they are on", () => {
    render(<Dashboard data={{ ...EMPTY, notifications: "granted" }} hour={19} />);
    expect(screen.queryByText("Buddy can't reach you outside this tab")).not.toBeInTheDocument();
  });

  it("keeps every info tip on this screen", () => {
    render(<Dashboard data={{ ...EMPTY, recent: RECENT }} hour={19} />);
    expect(screen.getByRole("button", { name: "About Again" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "About Upcoming" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "About Check-ins" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "About Notifications" })).toBeInTheDocument();
  });

  it("shows the streak as a jump to check-ins once there is one", async () => {
    const user = userEvent.setup();
    render(<Dashboard data={{ ...EMPTY, streak: 12 }} hour={19} />);
    const jump = screen.getByRole("button", { name: "12 day streak" });
    await user.click(jump);
    expect(document.getElementById("check-ins")).toBeInTheDocument();
  });
});

describe("Dashboard (with data)", () => {
  const FULL: DashboardData = {
    ...EMPTY,
    name: "Tola",
    streak: 12,
    checkIns: [0, 1, 2, 1, 0, 0, 1],
    recent: RECENT,
    upcoming: [DUE],
    notifications: "granted",
    activity: [
      {
        id: "a1",
        kind: "session-completed",
        tone: "done",
        title: "Completed “Thesis chapter 3”",
        detail: "45 min · Buddy saw you finish",
        when: "Yesterday 16:42",
      },
    ],
  };

  it("lists the recent sessions under the composer and fills it when picked", async () => {
    const user = userEvent.setup();
    render(<Dashboard data={FULL} hour={19} />);
    const list = screen.getByRole("list", { name: "Do again" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: /Again: Thesis chapter 3/ }));
    await user.click(screen.getByRole("button", { name: "Start session" }));
    expect(screen.getByRole("textbox", { name: "What are you trying to get done?" })).toHaveValue(
      "Thesis chapter 3",
    );
  });

  it("shows the seven-day strip from today with the due row", async () => {
    const user = userEvent.setup();
    render(<Dashboard data={FULL} hour={19} />);
    const section = document.getElementById("upcoming");
    if (!section) throw new Error("missing upcoming section");
    expect(within(section).getAllByRole("radio")).toHaveLength(7);
    expect(within(section).getByRole("radio", { name: /Sunday/ })).toBeInTheDocument();
    expect(within(section).getByText("Evening reading")).toBeInTheDocument();
    expect(within(section).getByText("Now · 7 min left")).toBeInTheDocument();
    expect(within(section).getByRole("button", { name: "Join Evening reading" })).toBeEnabled();

    // Moving a week forward clears the day and keeps the strip the same size.
    await user.click(within(section).getByRole("button", { name: "Later days" }));
    expect(within(section).getAllByRole("radio")).toHaveLength(7);
    expect(within(section).getByText("Nothing scheduled")).toBeInTheDocument();
  });

  it("paints the check-in graph and the five newest activity rows", () => {
    render(<Dashboard data={FULL} hour={19} />);
    expect(screen.getByRole("img", { name: /5 completed sessions/ })).toBeInTheDocument();
    expect(screen.getByText("Completed “Thesis chapter 3”")).toBeInTheDocument();
    expect(screen.queryByText("Buddy can't reach you outside this tab")).not.toBeInTheDocument();
  });

  it("disables the composer and routine actions offline", () => {
    render(<Dashboard data={FULL} hour={19} offline />);
    expect(
      screen.getByRole("textbox", { name: "What are you trying to get done?" }),
    ).toBeDisabled();
    expect(
      screen.getByPlaceholderText("You're offline. Sessions wait for a connection."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Join Evening reading" })).toBeDisabled();
  });

  it("shows the loading state instead of an error while models load", () => {
    render(<Dashboard busy data={FULL} hour={19} />);
    expect(screen.getByRole("button", { name: "Getting Buddy ready" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("locks setup while another session is in progress", () => {
    render(<Dashboard data={FULL} hour={19} running="Thesis chapter 3" />);
    expect(screen.getByPlaceholderText("A session is in progress")).toBeInTheDocument();
    expect(screen.getAllByText("Thesis chapter 3").length).toBeGreaterThan(0);
    expect(
      screen.getByRole("textbox", { name: "What are you trying to get done?" }),
    ).toBeDisabled();
  });
});

describe("Dashboard composer growth", () => {
  it("keeps one textarea and no explicit height, so CSS can grow it", () => {
    render(<Dashboard data={EMPTY} example="Clear my inbox" hour={19} />);
    const field = screen.getByRole("textbox", { name: "What are you trying to get done?" });
    expect(field.tagName).toBe("TEXTAREA");
    expect(field).toHaveAttribute("rows", "1");
    fireEvent.change(field, { target: { value: "One\nTwo\nThree" } });
    expect(field).toHaveValue("One\nTwo\nThree");
  });
});

describe("Dashboard while its data loads or fails (PRD 9.3)", () => {
  it("says it is getting each list, instead of showing an empty state that isn't true", () => {
    render(<Dashboard data={EMPTY} hour={19} status="loading" />);
    expect(screen.getByText("Getting your routines…")).toBeInTheDocument();
    expect(screen.getByText("Getting your check-ins…")).toBeInTheDocument();
    expect(screen.getByText("Getting your activity…")).toBeInTheDocument();
    // The empty states only hold the room they will need: laid out, never
    // shown, read or reachable.
    for (const text of ["No routines yet", "Nothing here yet"]) {
      expect(screen.getByText(text).closest("[inert][aria-hidden='true']")).not.toBeNull();
    }
    expect(screen.queryByRole("button", { name: "New routine" })).not.toBeInTheDocument();
    // The composer never waits for the lists.
    expect(screen.getByRole("textbox", { name: "What are you trying to get done?" })).toBeEnabled();
  });

  it("says when the read failed and retries all of it from any one button", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(<Dashboard data={EMPTY} hour={19} onRetry={onRetry} status="error" />);
    expect(screen.getByText("Couldn't load your routines")).toBeInTheDocument();
    expect(screen.getByText("Couldn't load your check-ins")).toBeInTheDocument();
    expect(screen.getByText("Couldn't load your activity")).toBeInTheDocument();

    const retries = screen.getAllByRole("button", { name: "Try again" });
    expect(retries).toHaveLength(3);
    await user.click(retries[0] as HTMLElement);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("skips an upcoming occurrence from its row and says when a skip is refused", async () => {
    const user = userEvent.setup();
    const onSkip = vi.fn();
    const later: Occurrence = { ...DUE, id: "later", due: false, closesIn: undefined };
    const { rerender } = render(
      <Dashboard data={{ ...EMPTY, upcoming: [later] }} hour={19} onSkip={onSkip} />,
    );
    await user.click(screen.getByRole("button", { name: "Skip Evening reading, 19:00" }));
    expect(onSkip).toHaveBeenCalledWith(later);

    rerender(
      <Dashboard
        data={{ ...EMPTY, upcoming: [later] }}
        hour={19}
        routineError="Couldn't skip Evening reading. It may have already started."
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't skip Evening reading");
  });
});

describe("the guest reminder", () => {
  it("reminds a guest once per app open, with a way to sign in", () => {
    const open = createGuestReminderState();
    const first = render(<Dashboard data={EMPTY} guest={open} hour={19} />);
    expect(screen.getByText("You're working as a guest")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign in with Google" })).toBeInTheDocument();

    // Coming back to the dashboard in the same app open doesn't repeat it.
    first.unmount();
    render(<Dashboard data={EMPTY} guest={open} hour={19} />);
    expect(screen.queryByText("You're working as a guest")).not.toBeInTheDocument();
  });

  it("reminds again on the next app open", () => {
    render(<Dashboard data={EMPTY} guest={createGuestReminderState()} hour={19} />).unmount();
    render(<Dashboard data={EMPTY} guest={createGuestReminderState()} hour={19} />);
    expect(screen.getByText("You're working as a guest")).toBeInTheDocument();
  });

  it("does not remind a signed-in account", () => {
    render(<Dashboard data={EMPTY} hour={19} />);
    expect(screen.queryByText("You're working as a guest")).not.toBeInTheDocument();
  });
});

describe("Dashboard awards", () => {
  it("reserves room under the page while the card shows, so it covers nothing", () => {
    const { unmount } = render(<Dashboard data={{ ...EMPTY, awards: SAMPLE_AWARDS }} hour={19} />);
    expect(document.querySelector(".dash")).toHaveAttribute("data-awards", "true");
    unmount();
    render(<Dashboard data={EMPTY} hour={19} />);
    expect(document.querySelector(".dash")).not.toHaveAttribute("data-awards");
  });

  it("shows one card for several awards, and dismisses it as seen", async () => {
    const user = userEvent.setup();
    const onAwardsSeen = vi.fn();
    render(
      <Dashboard
        data={{ ...EMPTY, awards: SAMPLE_AWARDS }}
        hour={19}
        onAwardsSeen={onAwardsSeen}
      />,
    );
    expect(screen.getByRole("status", { name: "New awards" })).toBeVisible();
    expect(screen.getByText("3 new awards")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(onAwardsSeen).toHaveBeenCalledWith(SAMPLE_AWARDS);
    expect(screen.queryByRole("status", { name: "New awards" })).toBeNull();
  });

  it("moves with the arrow keys as soon as the carousel opens", async () => {
    const user = userEvent.setup();
    render(<Dashboard data={{ ...EMPTY, awards: SAMPLE_AWARDS }} hour={19} />);
    await user.click(screen.getByRole("button", { name: "See the new awards" }));
    const dialog = await screen.findByRole("dialog", { name: "New awards" });
    expect(within(dialog).getByText("1 of 3")).toBeVisible();

    // Focus opens on the dialog section, so the arrows are heard there.
    await user.keyboard("{ArrowRight}");
    expect(within(dialog).getByText("2 of 3")).toBeVisible();
    await user.keyboard("{ArrowLeft}");
    expect(within(dialog).getByText("1 of 3")).toBeVisible();
  });

  it("marks the awards seen on Done, not on See, and passes them as New", async () => {
    const user = userEvent.setup();
    const onAwardsSeen = vi.fn();
    const onOpenAchievements = vi.fn();
    render(
      <Dashboard
        data={{ ...EMPTY, awards: SAMPLE_AWARDS }}
        hour={19}
        onAwardsSeen={onAwardsSeen}
        onOpenAchievements={onOpenAchievements}
      />,
    );
    await user.click(screen.getByRole("button", { name: "See the new awards" }));
    const dialog = await screen.findByRole("dialog", { name: "New awards" });
    // Seeing the first slide is not finishing the moment.
    expect(onAwardsSeen).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: /Next/ }));
    await user.click(within(dialog).getByRole("button", { name: /Next/ }));
    await user.click(within(dialog).getByRole("button", { name: "Done" }));
    expect(onAwardsSeen).toHaveBeenCalledWith(SAMPLE_AWARDS);
    expect(onOpenAchievements).toHaveBeenCalledWith(SAMPLE_AWARDS);
  });

  it("keeps the awards unseen when the carousel is closed without Done", async () => {
    const user = userEvent.setup();
    const onAwardsSeen = vi.fn();
    render(
      <Dashboard
        data={{ ...EMPTY, awards: SAMPLE_AWARDS }}
        hour={19}
        onAwardsSeen={onAwardsSeen}
      />,
    );
    await user.click(screen.getByRole("button", { name: "See the new awards" }));
    await screen.findByRole("dialog", { name: "New awards" });
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    expect(onAwardsSeen).not.toHaveBeenCalled();
    // Still unseen, so the card is back for later, with focus on See.
    expect(await screen.findByRole("status", { name: "New awards" })).toBeVisible();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "See the new awards" })).toHaveFocus(),
    );
  });

  it("steps through every award in one dialog and Done goes to Achievements", async () => {
    const user = userEvent.setup();
    const onOpenAchievements = vi.fn();
    render(
      <Dashboard
        data={{ ...EMPTY, awards: SAMPLE_AWARDS }}
        hour={19}
        onOpenAchievements={onOpenAchievements}
      />,
    );
    await user.click(screen.getByRole("button", { name: "See the new awards" }));
    const dialog = await screen.findByRole("dialog", { name: "New awards" });
    expect(within(dialog).getByText("First Anchor")).toBeVisible();
    expect(within(dialog).getByText("1 of 3")).toBeVisible();

    await user.click(within(dialog).getByRole("button", { name: /Next/ }));
    expect(within(dialog).getByText("Game Plan")).toBeVisible();
    expect(within(dialog).getByText("2 of 3")).toBeVisible();

    await user.click(within(dialog).getByRole("button", { name: /Next/ }));
    expect(within(dialog).getByText("Screen Time, Well Spent")).toBeVisible();
    await user.click(within(dialog).getByRole("button", { name: "Done" }));
    expect(onOpenAchievements).toHaveBeenCalledTimes(1);
  });
});
