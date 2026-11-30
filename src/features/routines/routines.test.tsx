import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createFakeRoutineApi } from "#test/routines-fakes";
import type { RoutineListing } from "~/lib/routines/api";
import { occurrenceAt } from "~/lib/routines/occurrences";
import type { Routine } from "~/lib/routines/routine";
import type { StoredSchedule } from "~/lib/routines/schedule";
import { newRoutineDefaults } from "./defaults";
import { RoutineCreated } from "./RoutineCreated";
import { earliestStart, RoutineEditor } from "./RoutineEditor";
import { RoutinesPage } from "./RoutinesPage";
import { RoutinesView } from "./RoutinesView";

// The calendar chunk is mocked: the page's job is to load it early and keep
// its two actions working once it is loaded, which the real module's ICS
// generation (covered by its own tests and the e2e) would only slow down.
const calendar = vi.hoisted(() => ({
  imports: 0,
  downloads: [] as string[],
  opens: [] as string[],
}));

vi.mock("./calendar", () => {
  calendar.imports += 1;
  return {
    downloadRoutineCalendar: (routine: { name: string }) => calendar.downloads.push(routine.name),
    openRoutineGoogleCalendar: (routine: { name: string }) => calendar.opens.push(routine.name),
    routineCalendarFile: () => "",
    routineGoogleCalendarUrl: () => "",
  };
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  calendar.downloads.length = 0;
  calendar.opens.length = 0;
});

// Rendering the whole editor (two date pickers, a time field and the setup
// tray) takes longer than the default 5s when the other UI test files run
// beside it; these tests still finish in a second or two undisturbed.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

/** Sunday 29 November 2026, 19:00 in London, the previews' clock. */
const NOW = Date.UTC(2026, 10, 29, 19, 0);
const TODAY = "2026-11-29";

function stored(rule: string, start: string, time: string): StoredSchedule {
  return { rule, start, time, timeZone: "Europe/London" };
}

function makeRoutine(overrides: Partial<Routine> = {}): Routine {
  return {
    id: "r1",
    name: "Evening reading",
    goal: "Read one chapter",
    where: "on-screen",
    mode: "focused",
    minutes: 25,
    keyNames: ["reading"],
    schedule: stored("FREQ=DAILY", "2026-11-02", "18:55"),
    createdAt: 0,
    updatedAt: null,
    deletedAt: null,
    pinned: null,
    ...overrides,
  };
}

function listingOf(
  routine: Routine,
  start: number | null,
  last?: RoutineListing["last"],
): RoutineListing {
  return {
    routine,
    next: start === null ? null : occurrenceAt(routine, start, { now: NOW, joinWindowMinutes: 10 }),
    last: last ?? null,
  };
}

const DUE_START = Date.UTC(2026, 10, 29, 18, 55);
const TOMORROW_START = Date.UTC(2026, 10, 30, 21, 30);

const dueRoutine = makeRoutine();
const tomorrowRoutine = makeRoutine({
  id: "r2",
  name: "Desk tidy",
  goal: "Tidy my desk",
  where: "offline",
  mode: null,
  minutes: 10,
  keyNames: [],
  schedule: stored("FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR", "2026-11-02", "21:30"),
});

const pageProps = {
  status: "ready" as const,
  now: NOW,
  onNew: () => undefined,
  onRetry: () => undefined,
};

const OFFLINE_NOTE =
  "You're offline. Joining, skipping, creating and editing wait until you're back online.";

describe("the routines page (PRD 9.11)", () => {
  it("puts the due routine first, with Join only on it", () => {
    render(
      <RoutinesPage
        {...pageProps}
        listings={[listingOf(tomorrowRoutine, TOMORROW_START), listingOf(dueRoutine, DUE_START)]}
      />,
    );

    const rows = [...document.querySelectorAll(".rt-row")];
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("Evening reading");
    expect(rows[0]).toHaveTextContent("Now · 5 min left");
    expect(rows[1]).toHaveTextContent("Desk tidy");
    expect(rows[1]).toHaveTextContent("Tomorrow, 21:30");

    expect(screen.getAllByRole("button", { name: /^Join / })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Join Evening reading" })).toBeEnabled();
    expect(rows[0]).toHaveTextContent("Every day");
    expect(rows[0]).toHaveTextContent("25 min · Focused · This device");
    expect(rows[1]).toHaveTextContent("10 min · Offline");
  });

  it("says what happened to the occurrence before the next", () => {
    render(
      <RoutinesPage
        {...pageProps}
        listings={[
          listingOf(tomorrowRoutine, TOMORROW_START, {
            kind: "routine-missed",
            occurrenceId: "r2_1",
            start: Date.UTC(2026, 10, 26, 7, 0),
          }),
        ]}
      />,
    );
    expect(screen.getByText("Missed Thu 07:00")).toBeInTheDocument();
  });

  it("shows one way in when there are no routines", () => {
    render(<RoutinesPage {...pageProps} listings={[]} />);
    expect(screen.getByRole("heading", { name: "No routines yet" })).toBeInTheDocument();
    expect(screen.getByText("A routine is a session on a schedule.")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "New routine" })).toHaveLength(1);
  });

  it("says it is loading instead of pretending there are none", () => {
    render(<RoutinesPage {...pageProps} listings={[]} status="loading" />);
    expect(screen.getByText("Getting your routines…")).toBeInTheDocument();
    expect(screen.queryByText("No routines yet")).toBeNull();
  });

  it("says a read failed and offers a retry", async () => {
    const user = userEvent.setup({ delay: null });
    const onRetry = vi.fn();
    render(
      <RoutinesPage
        {...pageProps}
        error="Couldn't load your routines."
        listings={[]}
        onRetry={onRetry}
        status="error"
      />,
    );
    expect(
      screen.getByRole("heading", { name: "Couldn't load your routines" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("pauses Join and New offline, and says why", () => {
    render(<RoutinesPage {...pageProps} listings={[listingOf(dueRoutine, DUE_START)]} offline />);
    expect(screen.getByText(OFFLINE_NOTE)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Join Evening reading" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "New routine" })).toBeDisabled();
  });

  it("keeps the offline line's room whether it shows or not", () => {
    const listings = [listingOf(dueRoutine, DUE_START)];
    const { rerender } = render(<RoutinesPage {...pageProps} listings={listings} />);
    const note = screen.getByText(OFFLINE_NOTE);
    // Online: in the page and in the way, so the rows never move, but
    // invisible and out of the accessibility tree.
    expect(note).toHaveAttribute("data-reserved", "true");
    expect(note).toHaveAttribute("aria-hidden", "true");
    expect(note).not.toHaveAttribute("role");

    rerender(<RoutinesPage {...pageProps} listings={listings} offline />);
    expect(screen.getByText(OFFLINE_NOTE)).toBe(note);
    expect(note).not.toHaveAttribute("data-reserved");
    expect(note).not.toHaveAttribute("aria-hidden");
    expect(note).toHaveAttribute("role", "status");
  });

  it("takes a routine with no sessions left without a Join", () => {
    render(
      <RoutinesPage
        {...pageProps}
        listings={[listingOf(makeRoutine({ id: "r3", name: "Finished" }), null)]}
      />,
    );
    expect(screen.getByText("No sessions left")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Join / })).toBeNull();
  });
});

describe("a new routine's starting values", () => {
  it("uses the account's session defaults, and the app's own without them", () => {
    expect(newRoutineDefaults(TODAY)).toMatchObject({ minutes: 25, mode: "relaxed" });
    expect(newRoutineDefaults(TODAY, { minutes: 10, mode: "focused" })).toMatchObject({
      where: "device",
      minutes: 10,
      mode: "focused",
    });
  });
});

describe("the routine editor (PRD 9.11)", () => {
  const defaults = newRoutineDefaults(TODAY);
  const common = {
    defaults,
    isOpen: true,
    maxMinutes: 180,
    onOpenChange: () => undefined,
    onSave: () => undefined,
    today: TODAY,
  };

  it("asks for the whole setup and the schedule, with the inventory's tips", () => {
    render(<RoutineEditor {...common} />);
    expect(screen.getByRole("heading", { name: "New routine" })).toBeInTheDocument();
    for (const name of ["Goal", "Name", "Where", "How long", "Mode", "Starts", "Repeats", "Ends"]) {
      expect(screen.getByText(name)).toBeInTheDocument();
    }
    for (const name of ["Name", "Where", "How long", "Mode", "Starts", "Repeats", "Ends"]) {
      expect(screen.getByRole("button", { name: `About ${name}` })).toBeInTheDocument();
    }
    expect(screen.getByRole("radio", { name: "Daily" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("Every day at 07:00")).toBeInTheDocument();
  });

  it("caps the name at the routines constant and previews one from the goal", async () => {
    const user = userEvent.setup({ delay: null });
    render(<RoutineEditor {...common} />);
    const name = screen.getByRole("textbox", { name: "Name" });
    expect(name).toHaveAttribute("maxlength", "40");
    await user.type(screen.getByRole("textbox", { name: "Goal" }), "Read one chapter");
    expect(name).toHaveAttribute("placeholder", "Read one chapter");
  });

  it("hands over the setup, the schedule and the watched words", async () => {
    const user = userEvent.setup({ delay: null });
    const onSave = vi.fn();
    render(<RoutineEditor {...common} onSave={onSave} />);
    await user.type(screen.getByRole("textbox", { name: "Goal" }), "Read one chapter");
    await user.click(screen.getByRole("radio", { name: "Focused" }));
    await user.click(screen.getByRole("radio", { name: "Weekly" }));
    await user.click(screen.getByRole("button", { name: "Create routine" }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        goal: "Read one chapter",
        where: "on-screen",
        minutes: 25,
        mode: "focused",
        schedule: expect.objectContaining({ unit: "week" }),
      }),
    );
  });

  it("keeps Mode in place but off for an offline routine", async () => {
    const user = userEvent.setup({ delay: null });
    render(<RoutineEditor {...common} />);
    await user.click(screen.getByRole("radio", { name: "Offline" }));
    const mode = screen.getByRole("radiogroup", { name: "Mode" });
    expect(mode.querySelectorAll("button[disabled]")).toHaveLength(3);
  });

  it("says once that edits apply from the next occurrence, only when editing", () => {
    const { unmount } = render(
      <RoutineEditor {...common} onDelete={() => undefined} routine={dueRoutine} />,
    );
    expect(screen.getAllByText("Changes apply from the next occurrence.")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Delete Evening reading" })).toBeInTheDocument();
    unmount();
    render(<RoutineEditor {...common} />);
    expect(screen.queryByText("Changes apply from the next occurrence.")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Delete/ })).toBeNull();
  });

  it("says what's missing without moving the form", async () => {
    const user = userEvent.setup({ delay: null });
    const onSave = vi.fn();
    render(<RoutineEditor {...common} onSave={onSave} showMissing />);
    expect(screen.getByText("Say what the session is for")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create routine" }));
    expect(onSave).not.toHaveBeenCalled();
  });

  it("cannot save offline, and says the change is waiting", () => {
    render(<RoutineEditor {...common} offline />);
    expect(screen.getByRole("button", { name: "Create routine" })).toBeDisabled();
    expect(
      screen.getByText("You're offline. Changes wait until you're back online."),
    ).toBeInTheDocument();
  });

  it("turns Ends into a date or a count, with the sentence following", async () => {
    const user = userEvent.setup({ delay: null });
    render(<RoutineEditor {...common} />);
    await user.click(screen.getByRole("radio", { name: "After" }));
    expect(screen.getByText("Every day at 07:00, 10 times")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "How many times" })).toHaveValue("10");
    await user.click(screen.getByRole("radio", { name: "On" }));
    expect(screen.getByRole("button", { name: /Last day: open the calendar/ })).toBeInTheDocument();
  });

  it("keeps an edited routine's first day selectable after it has passed", () => {
    expect(earliestStart(undefined, TODAY)).toBe(TODAY);
    expect(earliestStart(dueRoutine, TODAY)).toBe("2026-11-02");
    const future = makeRoutine({ schedule: stored("FREQ=DAILY", "2026-12-05", "07:00") });
    expect(earliestStart(future, TODAY)).toBe(TODAY);
  });
});

describe("the routine created dialog (PRD 9.11)", () => {
  it("says the first session and offers both calendar actions", async () => {
    const user = userEvent.setup({ delay: null });
    const onCalendarFile = vi.fn();
    const onGoogleCalendar = vi.fn();
    const onOpenChange = vi.fn();
    render(
      <RoutineCreated
        joinWindowMinutes={10}
        now={NOW}
        onCalendarFile={onCalendarFile}
        onGoogleCalendar={onGoogleCalendar}
        onOpenChange={onOpenChange}
        routine={dueRoutine}
      />,
    );
    expect(screen.getByRole("heading", { name: "Evening reading" })).toBeInTheDocument();
    // 18:55 is still inside its join window at 19:00, so it is the first one.
    expect(screen.getByText("Sun 29 Nov, 18:55")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "About Calendar file" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Calendar file" }));
    expect(onCalendarFile).toHaveBeenCalledWith(dueRoutine);
    await user.click(screen.getByRole("button", { name: "Google Calendar" }));
    expect(onGoogleCalendar).toHaveBeenCalledWith(dueRoutine);
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("the routines screen wiring", () => {
  function renderView(
    api = createFakeRoutineApi({ now: () => NOW, timeZone: "Europe/London" }),
    offline = false,
  ) {
    const onJoined = vi.fn();
    const view = (isOffline: boolean) => (
      <RoutinesView
        api={api}
        example="Read one chapter"
        joinWindowMinutes={10}
        maxMinutes={180}
        now={() => NOW}
        offline={isOffline}
        onJoined={onJoined}
        syncClock={async () => undefined}
        timeZone="Europe/London"
      />
    );
    const rendered = render(view(offline));
    return {
      onJoined,
      api,
      offline: (next: boolean) => rendered.rerender(view(next)),
    };
  }

  it("loads the calendar chunk once the list is up, so its actions work offline", async () => {
    const user = userEvent.setup({ delay: null });
    const api = createFakeRoutineApi({
      now: () => NOW,
      timeZone: "Europe/London",
      routines: [tomorrowRoutine],
    });
    const { offline } = renderView(api);
    await screen.findByText("Desk tidy");
    // No menu was opened and no action was pressed yet.
    await waitFor(() => expect(calendar.imports).toBe(1));

    offline(true);
    await user.click(screen.getByRole("button", { name: "More for Desk tidy" }));
    await user.click(await screen.findByRole("menuitem", { name: "Calendar file" }));
    await waitFor(() => expect(calendar.downloads).toEqual(["Desk tidy"]));
    expect(screen.queryByText(/Couldn't (make|load) the calendar file/)).toBeNull();
  });

  it("creates, edits, skips and deletes a routine through the engine", async () => {
    const user = userEvent.setup({ delay: null });
    renderView();
    await screen.findByRole("heading", { name: "No routines yet" });
    await user.click(screen.getByRole("button", { name: "New routine" }));

    const dialog = await screen.findByRole("dialog", { name: "New routine" });
    await user.type(within(dialog).getByRole("textbox", { name: "Goal" }), "Read one chapter");
    await user.click(screen.getByRole("button", { name: "Create routine" }));

    // The post-create dialog names the routine made from the goal.
    const created = await screen.findByRole("dialog", { name: /Read one chapter/ });
    await user.click(within(created).getByRole("button", { name: "Done" }));
    await screen.findByText("Tomorrow, 07:00");

    // Skip the occurrence, then edit the name.
    await user.click(screen.getByRole("button", { name: "More for Read one chapter" }));
    await user.click(await screen.findByRole("menuitem", { name: /^Skip / }));
    await screen.findByText(/^Skipped Mon 07:00$/);

    await user.click(screen.getByRole("button", { name: "More for Read one chapter" }));
    await user.click(await screen.findByRole("menuitem", { name: "Edit" }));
    const edit = await screen.findByRole("dialog", { name: "Edit routine" });
    const name = screen.getByRole("textbox", { name: "Name" });
    await user.clear(name);
    await user.type(name, "Evening reading");
    await user.click(within(edit).getByRole("button", { name: "Save" }));
    await screen.findByText("Evening reading");

    // Delete asks first, then the page is empty again.
    await user.click(screen.getByRole("button", { name: "More for Evening reading" }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("Delete Evening reading?");
    expect(confirm).toHaveTextContent("Its upcoming sessions go. Past activity and awards stay.");
    await user.click(within(confirm).getByRole("button", { name: "Delete routine" }));
    await screen.findByRole("heading", { name: "No routines yet" });
    expect(screen.queryByText("Evening reading")).toBeNull();
    // The menu button went with the row; the empty page's one way in has focus.
    await waitFor(() => expect(screen.getByRole("button", { name: "New routine" })).toHaveFocus());
  });

  it("moves focus to the next routine's menu after a delete", async () => {
    const user = userEvent.setup({ delay: null });
    const api = createFakeRoutineApi({
      now: () => NOW,
      timeZone: "Europe/London",
      routines: [dueRoutine, tomorrowRoutine],
    });
    renderView(api);
    await screen.findByText("Desk tidy");

    await user.click(screen.getByRole("button", { name: "More for Evening reading" }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete" }));
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Delete routine",
      }),
    );

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "More for Desk tidy" })).toHaveFocus(),
    );
    expect(screen.queryByText("Evening reading")).toBeNull();
  });

  it("hands a due occurrence to the session with the routine's own setup", async () => {
    const user = userEvent.setup({ delay: null });
    const api = createFakeRoutineApi({
      now: () => NOW,
      timeZone: "Europe/London",
      routines: [dueRoutine],
    });
    const { onJoined } = renderView(api);
    await user.click(await screen.findByRole("button", { name: "Join Evening reading" }));
    expect(onJoined).toHaveBeenCalledWith({
      occurrenceId: `r1_${DUE_START}`,
      name: "Evening reading",
      setup: {
        goal: "Read one chapter",
        where: "device",
        minutes: 25,
        mode: "focused",
        keyNames: ["reading"],
      },
    });
  });

  it("does not join when the window has already closed", async () => {
    // A minute after the join window ended: the row is stale until refreshed.
    const later = DUE_START + 11 * 60_000;
    const api = createFakeRoutineApi({
      now: () => later,
      timeZone: "Europe/London",
      routines: [dueRoutine],
    });
    const { onJoined } = renderView(api);
    await screen.findByText("Evening reading");
    const join = screen.queryByRole("button", { name: "Join Evening reading" });
    expect(join).toBeNull();
    expect(onJoined).not.toHaveBeenCalled();
  });
});

describe("a failed save", () => {
  it("keeps the editor open with one line saying so", async () => {
    const user = userEvent.setup({ delay: null });
    const api = createFakeRoutineApi({ now: () => NOW, timeZone: "Europe/London" });
    vi.spyOn(api, "saveRoutine").mockRejectedValueOnce(new Error("network down"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    render(
      <RoutinesView
        api={api}
        example="Read one chapter"
        joinWindowMinutes={10}
        maxMinutes={180}
        now={() => NOW}
        offline={false}
        onJoined={() => undefined}
        syncClock={async () => undefined}
        timeZone="Europe/London"
      />,
    );
    await screen.findByRole("heading", { name: "No routines yet" });
    await user.click(screen.getByRole("button", { name: "New routine" }));
    await user.type(screen.getByRole("textbox", { name: "Goal" }), "Read one chapter");
    await user.click(screen.getByRole("button", { name: "Create routine" }));
    await waitFor(() =>
      expect(screen.getByText("Couldn't save. Check your connection.")).toBeInTheDocument(),
    );
    expect(screen.getByRole("dialog", { name: "New routine" })).toBeInTheDocument();
  });
});
