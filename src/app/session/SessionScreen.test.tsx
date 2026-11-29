import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSessionEnvironment, type FakeSessionEnvironment } from "~/lib/session/fakes";
import { BuddyWindow } from "./BuddyWindow";
import { fakeSessionConfig } from "./fake-session";
import { DEFAULT_SESSION_CONFIG } from "./machine/config";
import { FakeAudio } from "./music/fake-audio";
import { type SessionEnvironmentFactory, SessionScreen } from "./SessionScreen";
import type { SessionSetup } from "./types";

const leaveMock = vi.hoisted(() => {
  type Blocked = { status: "blocked"; proceed: () => void; reset: () => void };
  type Options = {
    shouldBlockFn: () => boolean | Promise<boolean>;
    enableBeforeUnload?: boolean | (() => boolean);
  };
  let blocked: Blocked | null = null;
  let options: Options | null = null;
  return {
    setBlocked(next: Blocked | null) {
      blocked = next;
    },
    get blocked() {
      return blocked;
    },
    setOptions(next: Options | null) {
      options = next;
    },
    get options() {
      return options;
    },
  };
});

vi.mock("@tanstack/react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-router")>();
  return {
    ...actual,
    useNavigate: () => () => undefined,
    useBlocker: (options: unknown) => {
      leaveMock.setOptions(options as Parameters<typeof leaveMock.setOptions>[0]);
      return (
        leaveMock.blocked ?? {
          status: "idle",
          current: undefined,
          next: undefined,
          action: undefined,
          proceed: undefined,
          reset: undefined,
        }
      );
    },
  };
});

const DEVICE: SessionSetup = {
  goal: "Pay the electricity bill",
  where: "device",
  minutes: 25,
  mode: "focused",
  keyNames: ["electricity bill", "billing page"],
};

const OFFLINE: SessionSetup = {
  goal: "Cook dinner from the new recipe",
  where: "offline",
  minutes: 25,
  keyNames: [],
};

const CONFIG = {
  ...fakeSessionConfig(DEFAULT_SESSION_CONFIG),
  // Keep the idle timer out of the way; the off-task nudge is what we drive.
  idleNudgeSeconds: 120,
};

let clockNow = 0;

function deferred() {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function fakeEnvironment(
  options: Parameters<typeof createFakeSessionEnvironment>[0] = {},
): FakeSessionEnvironment {
  return createFakeSessionEnvironment({
    now: () => clockNow,
    nano: {
      keyNames: JSON.stringify({ keyNames: [...DEVICE.keyNames] }),
      buddy: "So that's the plan. Share your whole screen and I'll start.",
    },
    speechQuality: "command",
    ...options,
  });
}

function factoryFor(environment: FakeSessionEnvironment): SessionEnvironmentFactory {
  return (sink) => {
    environment.connect(sink);
    return environment;
  };
}

function renderSession(
  setup: SessionSetup,
  environment: FakeSessionEnvironment,
  extra: Partial<Parameters<typeof SessionScreen>[0]> = {},
) {
  return render(
    <SessionScreen
      config={CONFIG}
      createEnvironment={factoryFor(environment)}
      handoff={{ kind: "setup", setup }}
      {...extra}
    />,
  );
}

beforeEach(() => {
  clockNow = 0;
});

afterEach(() => {
  cleanup();
  leaveMock.setBlocked(null);
  leaveMock.setOptions(null);
});

describe("the intro", () => {
  it("asks for the plan with a mic when voice input is on", async () => {
    const environment = fakeEnvironment();
    renderSession(DEVICE, environment);

    expect(await screen.findByRole("heading", { name: "Session with Buddy" })).toBeVisible();
    expect(screen.getByText(/What's your plan\?/)).toBeVisible();
    expect(screen.getByRole("textbox", { name: "Your plan" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Say it" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Skip" })).toBeVisible();
    // The facts and the goal are there; the checker never shows the plan back.
    expect(screen.getByText("Focused")).toBeVisible();
    expect(screen.getByText("Pay the electricity bill")).toBeVisible();
  });

  it("has no mic when the speech pack cannot run", async () => {
    const environment = fakeEnvironment({ speechQuality: undefined });
    renderSession(DEVICE, environment, { voiceAvailable: false });
    await screen.findByRole("heading", { name: "Session with Buddy" });
    expect(screen.queryByRole("button", { name: "Say it" })).toBeNull();
  });

  it("listens without showing the words, then sends them", async () => {
    const user = userEvent.setup();
    const environment = fakeEnvironment();
    renderSession(DEVICE, environment);
    await screen.findByRole("heading", { name: "Session with Buddy" });

    await user.click(screen.getByRole("button", { name: "Say it" }));
    expect(screen.getByText("Listening")).toBeVisible();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Stop and send" })).toBeVisible();

    environment.speech.say("pay the bill and log in");
    await user.click(screen.getByRole("button", { name: "Stop and send" }));

    await waitFor(() => expect(environment.buddyInputs.length).toBe(1));
    expect(environment.buddyInputs[0]).toMatchObject({
      kind: "plan",
      plan: "pay the bill and log in",
    });
    expect(screen.queryByText("pay the bill and log in")).toBeNull();
  });

  it("clears the countdown when listening stops on its own", async () => {
    const environment = fakeEnvironment();
    renderSession(DEVICE, environment);
    await screen.findByRole("heading", { name: "Session with Buddy" });

    vi.useFakeTimers();
    try {
      const baseline = vi.getTimerCount();
      fireEvent.click(screen.getByRole("button", { name: "Say it" }));
      expect(screen.getByText("Listening")).toBeVisible();
      const during = vi.getTimerCount();
      expect(during).toBeGreaterThan(baseline);

      act(() => environment.speech.emitListening(false));

      expect(screen.queryByText("Listening")).toBeNull();
      expect(vi.getTimerCount()).toBe(during - 1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("cancels a recording without sending it", async () => {
    const user = userEvent.setup();
    const environment = fakeEnvironment();
    renderSession(DEVICE, environment);
    await screen.findByRole("heading", { name: "Session with Buddy" });

    await user.click(screen.getByRole("button", { name: "Say it" }));
    environment.speech.say("never mind");
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.queryByText("Listening")).toBeNull();
    expect(environment.speech.results).toEqual([]);
    expect(environment.buddyInputs).toEqual([]);
  });

  it("reveals Buddy's words when their audio starts, never ahead of it", async () => {
    const user = userEvent.setup();
    const environment = fakeEnvironment({
      nano: {
        keyNames: JSON.stringify({ keyNames: [...DEVICE.keyNames] }),
        buddy: "Nice plan. Go get lesson 4.",
        stream: { chunks: ["Nice plan. ", "Go get lesson 4. "] },
      },
      voice: { manual: true },
    });
    renderSession(DEVICE, environment);
    await screen.findByRole("heading", { name: "Session with Buddy" });

    await user.type(screen.getByRole("textbox", { name: "Your plan" }), "read chapter 4");
    await user.click(screen.getByRole("button", { name: "Send" }));

    // Both sentences were generated; no audio has started, so no caption.
    await waitFor(() => expect(environment.spoken).toEqual(["Nice plan.", "Go get lesson 4."]));
    expect(screen.queryByText("Nice plan.")).toBeNull();
    // The reply is written but waiting on its first audio: Buddy is thinking,
    // not showing the intro text under a Share button.
    expect(await screen.findByRole("button", { name: "Share screen" })).toBeVisible();
    expect(screen.getByText("Buddy is thinking")).toBeInTheDocument();
    expect(screen.queryByText(/What's your plan\?/)).toBeNull();

    // The first line starts: only it is shown, though the second exists.
    act(() => environment.voice.playNext());
    expect(await screen.findByText("Nice plan.")).toBeVisible();
    expect(screen.queryByText(/Go get lesson 4/)).toBeNull();

    // The second line starts: the full reply is now captioned.
    act(() => environment.voice.playNext());
    await waitFor(() => expect(screen.getByText("Nice plan. Go get lesson 4.")).toBeVisible());
  });

  it("starts the first audio before the reply has finished", async () => {
    const user = userEvent.setup();
    const hold = deferred();
    const environment = fakeEnvironment({
      nano: {
        keyNames: JSON.stringify({ keyNames: [...DEVICE.keyNames] }),
        buddy: "Nice plan. Go get lesson 4.",
        stream: { chunks: ["Nice plan. "], hold: hold.promise },
      },
      voice: { manual: true },
    });
    renderSession(DEVICE, environment);
    await screen.findByRole("heading", { name: "Session with Buddy" });

    await user.type(screen.getByRole("textbox", { name: "Your plan" }), "read chapter 4");
    await user.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(environment.spoken).toEqual(["Nice plan."]));

    act(() => environment.voice.playNext());
    expect(await screen.findByText("Nice plan.")).toBeVisible();
    // The model is still writing, so the session cannot have moved on.
    expect(screen.queryByRole("button", { name: "Share screen" })).toBeNull();

    hold.resolve();
    expect(await screen.findByRole("button", { name: "Share screen" })).toBeVisible();
    expect(screen.getByText("Nice plan.")).toBeVisible();
  });

  it("offers End while the reply is still being written", async () => {
    const user = userEvent.setup();
    const hold = deferred();
    const environment = fakeEnvironment({
      nano: {
        keyNames: JSON.stringify({ keyNames: [...DEVICE.keyNames] }),
        buddy: "Nice plan. Go get lesson 4.",
        stream: { chunks: ["Nice plan. "], holdAfter: 1, hold: hold.promise },
      },
      voice: { manual: true },
    });
    renderSession(DEVICE, environment);
    await screen.findByRole("heading", { name: "Session with Buddy" });

    await user.type(screen.getByRole("textbox", { name: "Your plan" }), "read chapter 4");
    await user.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(environment.spoken).toEqual(["Nice plan."]));

    // The composer is disabled while Buddy writes, but backing out is not.
    const end = await screen.findByRole("button", { name: "End" });
    expect(end).toBeVisible();
    await user.click(end);
    expect(await screen.findByRole("heading", { name: "Session ended" })).toBeVisible();
    expect(environment.captions.getSnapshot()).toEqual({ text: "", live: false });
    hold.resolve();
  });

  it("releases the stream held for the End test through the browser bridge", async () => {
    const user = userEvent.setup();
    render(
      <SessionScreen
        config={CONFIG}
        handoff={{ kind: "setup", setup: DEVICE }}
        scenario="streaming-end"
      />,
    );
    await screen.findByRole("heading", { name: "Session with Buddy" });

    await user.type(screen.getByRole("textbox", { name: "Your plan" }), "read chapter 4");
    await user.click(screen.getByRole("button", { name: "Send" }));

    // The scenario holds the second sentence until the bridge releases it, so
    // the e2e can tell End stopping the reply from the chunk never arriving.
    await waitFor(() =>
      expect(window.__sessionFake?.voiceQueued()).toEqual(["So that's the plan."]),
    );
    act(() => window.__sessionFake?.releaseStream());
    await waitFor(() =>
      expect(window.__sessionFake?.voiceQueued()).toEqual([
        "So that's the plan.",
        "Share your whole screen and I'll start.",
      ]),
    );
  });

  it("keeps End and Share screen usable while the reply waits for its first audio", async () => {
    const user = userEvent.setup();
    const environment = fakeEnvironment({
      nano: {
        keyNames: JSON.stringify({ keyNames: [...DEVICE.keyNames] }),
        buddy: "Nice plan. Go get lesson 4.",
        stream: { chunks: ["Nice plan. "] },
      },
      voice: { manual: true },
    });
    renderSession(DEVICE, environment);
    await screen.findByRole("heading", { name: "Session with Buddy" });

    await user.type(screen.getByRole("textbox", { name: "Your plan" }), "read chapter 4");
    await user.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(environment.spoken).toEqual(["Nice plan."]));

    // The reply is written, the share screen is up, and the caption is live
    // with nothing shown: Buddy is waiting for its first audio.
    expect(screen.getByText("Buddy is thinking")).toBeInTheDocument();
    const share = screen.getByRole("button", { name: "Share screen" });
    const end = screen.getByRole("button", { name: "End" });
    expect(share).toBeEnabled();
    expect(end).toBeEnabled();

    // Backing out still works in that gap, and takes the waiting caption.
    await user.click(end);
    expect(await screen.findByRole("heading", { name: "Session ended" })).toBeVisible();
    expect(environment.captions.getSnapshot()).toEqual({ text: "", live: false });
  });

  it("shows the loading state while the model is not ready", async () => {
    const environment = fakeEnvironment();
    renderSession(DEVICE, environment, { modelLoading: true });
    await screen.findByRole("heading", { name: "Session with Buddy" });
    expect(screen.getByText("Getting Buddy ready on this computer")).toBeVisible();
    expect(screen.queryByRole("textbox", { name: "Your plan" })).toBeNull();
    expect(screen.getByRole("button", { name: "End" })).toBeVisible();
  });

  it("says notifications are off when they are", async () => {
    const environment = fakeEnvironment({ notifications: "default" });
    renderSession(DEVICE, environment);
    await screen.findByRole("heading", { name: "Session with Buddy" });
    expect(screen.getByText(/Notifications are off/)).toBeVisible();
  });
});

describe("sharing and watching", () => {
  async function reachWatchingView(environment: FakeSessionEnvironment) {
    const user = userEvent.setup();
    const view = renderSession(DEVICE, environment);
    await screen.findByRole("heading", { name: "Session with Buddy" });
    await user.click(screen.getByRole("button", { name: "Skip" }));
    await screen.findByRole("button", { name: "Share screen" });
    await user.click(screen.getByRole("button", { name: "Share screen" }));
    await screen.findByRole("button", { name: "Open Buddy window" });
    return { user, view };
  }

  async function reachWatching(environment: FakeSessionEnvironment) {
    return (await reachWatchingView(environment)).user;
  }

  it("starts from a whole-screen share and shows the calm face", async () => {
    const environment = fakeEnvironment();
    await reachWatching(environment);
    expect(screen.getByText(/Watching for electricity bill · billing page/)).toBeVisible();
    expect(screen.getByRole("img", { name: "Buddy sees you on task" })).toBeVisible();
    expect(environment.persistenceRecords.starts).toHaveLength(1);
    expect(environment.persistenceRecords.starts[0]).toMatchObject({
      goal: DEVICE.goal,
      place: "on-screen",
      mode: "focused",
    });
  });

  it("explains a window or tab share and offers Share again", async () => {
    const user = userEvent.setup();
    const environment = fakeEnvironment({
      share: { kind: "wrong-surface", surface: "tab" },
    });
    renderSession(DEVICE, environment);
    await screen.findByRole("heading", { name: "Session with Buddy" });
    await user.click(screen.getByRole("button", { name: "Skip" }));
    await user.click(screen.getByRole("button", { name: "Share screen" }));

    expect(
      await screen.findByText("I need your whole screen, not a window or a tab."),
    ).toBeVisible();
    expect(screen.getByRole("list", { name: /Choose Entire screen/ })).toBeVisible();
    expect(screen.getByRole("button", { name: "Share screen" })).toBeVisible();
    expect(screen.getByRole("button", { name: "End" })).toBeVisible();
  });

  it("nudges once in Focused, speaks it once and notifies when the window is closed", async () => {
    const environment = fakeEnvironment();
    await reachWatching(environment);

    act(() => environment.emitFrame("off-task"));
    await waitFor(() =>
      expect(screen.getByRole("img", { name: "Buddy noticed something off task" })).toBeVisible(),
    );

    clockNow += 1100;
    act(() => environment.emitFrame("off-task"));
    expect(await screen.findByText("Looks like you've drifted. Still on it?")).toBeVisible();
    expect(screen.getByRole("img", { name: "Buddy is nudging you" })).toBeVisible();
    expect(environment.spoken).toEqual(["Looks like you've drifted. Still on it?"]);
    expect(environment.sentNotifications.map((item) => item.kind)).toEqual(["nudge"]);

    // A second threshold logs a nudge but neither speaks nor notifies again.
    clockNow += 1100;
    act(() => environment.emitFrame("off-task"));
    expect(environment.spoken).toHaveLength(1);
    expect(environment.sentNotifications).toHaveLength(1);

    act(() => environment.emitFrame("on-task"));
    await waitFor(() =>
      expect(screen.queryByText("Looks like you've drifted. Still on it?")).toBeNull(),
    );
  });

  it("does not notify while Buddy's window is open", async () => {
    const environment = fakeEnvironment({ pip: true });
    const user = await reachWatching(environment);
    await user.click(screen.getByRole("button", { name: "Open Buddy window" }));
    expect(environment.pip.isOpen()).toBe(true);

    clockNow += 1100;
    act(() => environment.emitFrame("off-task"));
    clockNow += 1100;
    act(() => environment.emitFrame("off-task"));

    expect(await screen.findByText("Looks like you've drifted. Still on it?")).toBeVisible();
    expect(environment.sentNotifications).toHaveLength(0);
  });

  it("ends when the share stops, saves the outcome and shows the ended page", async () => {
    const environment = fakeEnvironment();
    await reachWatching(environment);

    act(() => environment.emitShareStopped());

    expect(await screen.findByRole("heading", { name: "Session ended" })).toBeVisible();
    await waitFor(() => expect(environment.persistenceRecords.finishes).toHaveLength(1));
    expect(environment.persistenceRecords.finishes[0]).toMatchObject({
      goal: DEVICE.goal,
      place: "on-screen",
    });
    expect(screen.getByRole("button", { name: "Back to dashboard" })).toBeVisible();
  });

  it("stops the music when the session ends", async () => {
    FakeAudio.made = [];
    vi.stubGlobal("Audio", FakeAudio);
    try {
      const environment = fakeEnvironment();
      const user = await reachWatching(environment);
      await user.click(screen.getByLabelText("Calming music"));
      expect(FakeAudio.made.length).toBeGreaterThan(0);
      expect(FakeAudio.made.some((audio) => !audio.paused)).toBe(true);

      await user.click(screen.getByRole("button", { name: "End" }));
      await screen.findByRole("heading", { name: "Session ended" });

      expect(FakeAudio.made.every((audio) => audio.paused)).toBe(true);
      expect(FakeAudio.made.every((audio) => audio.src === "")).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("moves focus to the next meaningful element as the session moves on", async () => {
    const environment = fakeEnvironment();
    const user = userEvent.setup();
    renderSession(DEVICE, environment);
    await screen.findByRole("heading", { name: "Session with Buddy" });

    await user.click(screen.getByRole("button", { name: "Skip" }));
    expect(await screen.findByRole("button", { name: "Share screen" })).toHaveFocus();

    await user.click(screen.getByRole("button", { name: "Share screen" }));
    expect(await screen.findByRole("button", { name: "Open Buddy window" })).toHaveFocus();

    await user.click(screen.getByRole("button", { name: "End" }));
    expect(await screen.findByRole("heading", { name: "Session ended" })).toHaveFocus();
  });

  it("moves focus after the plan is sent", async () => {
    const environment = fakeEnvironment();
    const user = userEvent.setup();
    renderSession(DEVICE, environment);
    await screen.findByRole("heading", { name: "Session with Buddy" });

    await user.type(screen.getByRole("textbox", { name: "Your plan" }), "pay the bill");
    await user.keyboard("{Enter}");

    expect(await screen.findByRole("button", { name: "Share screen" })).toHaveFocus();
  });

  it("asks before leaving a running session and ends it on confirm", async () => {
    const environment = fakeEnvironment();
    const { user, view } = await reachWatchingView(environment);
    expect(leaveMock.options?.shouldBlockFn()).toBe(true);
    const beforeUnload = leaveMock.options?.enableBeforeUnload;
    expect(typeof beforeUnload === "function" ? beforeUnload() : beforeUnload).toBe(true);

    const proceed = vi.fn();
    const reset = vi.fn();
    leaveMock.setBlocked({ status: "blocked", proceed, reset });
    view.rerender(
      <SessionScreen
        config={CONFIG}
        createEnvironment={factoryFor(environment)}
        handoff={{ kind: "setup", setup: DEVICE }}
      />,
    );

    expect(await screen.findByRole("alertdialog")).toBeVisible();
    expect(screen.getByRole("heading", { name: "End this session?" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "End session" }));

    await waitFor(() => expect(environment.persistenceRecords.finishes).toHaveLength(1));
    await waitFor(() => expect(proceed).toHaveBeenCalled());
    expect(reset).not.toHaveBeenCalled();
  });

  it("keeps the session going when the user says so", async () => {
    const environment = fakeEnvironment();
    const { user, view } = await reachWatchingView(environment);
    const proceed = vi.fn();
    const reset = vi.fn();
    leaveMock.setBlocked({ status: "blocked", proceed, reset });
    view.rerender(
      <SessionScreen
        config={CONFIG}
        createEnvironment={factoryFor(environment)}
        handoff={{ kind: "setup", setup: DEVICE }}
      />,
    );

    await user.click(await screen.findByRole("button", { name: "Keep going" }));

    expect(reset).toHaveBeenCalled();
    expect(proceed).not.toHaveBeenCalled();
    expect(environment.persistenceRecords.finishes).toHaveLength(0);
  });

  it("keeps the session going on Escape", async () => {
    const environment = fakeEnvironment();
    const { user, view } = await reachWatchingView(environment);
    const proceed = vi.fn();
    const reset = vi.fn();
    leaveMock.setBlocked({ status: "blocked", proceed, reset });
    view.rerender(
      <SessionScreen
        config={CONFIG}
        createEnvironment={factoryFor(environment)}
        handoff={{ kind: "setup", setup: DEVICE }}
      />,
    );

    await screen.findByRole("alertdialog");
    await user.keyboard("{Escape}");

    expect(reset).toHaveBeenCalled();
    expect(proceed).not.toHaveBeenCalled();
    expect(environment.persistenceRecords.finishes).toHaveLength(0);
  });

  it("waits for the save on the ended page instead of asking again", async () => {
    const environment = fakeEnvironment();
    const { user, view } = await reachWatchingView(environment);

    // Hold the save so the ended page stays in "saving".
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const finish = environment.persistence.finish.bind(environment.persistence);
    environment.persistence.finish = async (record) => {
      await held;
      await finish(record);
    };

    await user.click(screen.getByRole("button", { name: "End" }));
    expect(await screen.findByText("Saving this session…")).toBeVisible();

    const proceed = vi.fn();
    const reset = vi.fn();
    leaveMock.setBlocked({ status: "blocked", proceed, reset });
    view.rerender(
      <SessionScreen
        config={CONFIG}
        createEnvironment={factoryFor(environment)}
        handoff={{ kind: "setup", setup: DEVICE }}
      />,
    );

    // END was already sent, so Back must not ask "End this session?" again.
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(reset).not.toHaveBeenCalled();

    await act(async () => {
      release();
      await held;
    });
    await waitFor(() => expect(proceed).toHaveBeenCalled());
    expect(environment.persistenceRecords.finishes).toHaveLength(1);
  });

  it("lets the intro leave without a record", async () => {
    const environment = fakeEnvironment();
    renderSession(DEVICE, environment);
    await screen.findByRole("heading", { name: "Session with Buddy" });
    expect(leaveMock.options?.shouldBlockFn()).toBe(false);
    const beforeUnload = leaveMock.options?.enableBeforeUnload;
    expect(typeof beforeUnload === "function" ? beforeUnload() : beforeUnload).toBe(false);
  });

  it("shows the offline chip when the network goes away", async () => {
    const environment = fakeEnvironment();
    await reachWatching(environment);

    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    expect(await screen.findByText(/This session saves when you're back/)).toBeVisible();
  });
});

describe("offline sessions", () => {
  it("waits for Start after the intro and then keeps time without watching", async () => {
    const user = userEvent.setup();
    const environment = fakeEnvironment();
    renderSession(OFFLINE, environment);
    await screen.findByRole("heading", { name: "Session with Buddy" });
    expect(screen.getByText(/I'm not watching anything this time/)).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Skip" }));
    expect(await screen.findByText("Press Start when you're ready.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Share screen" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Start" }));
    await screen.findByRole("button", { name: "Open Buddy window" });
    expect(screen.getByText("Not watching")).toBeVisible();
    expect(screen.queryByText(/Watching for/)).toBeNull();
    expect(screen.queryByRole("img", { name: /Buddy sees you on task/ })).toBeNull();
    expect(environment.persistenceRecords.starts[0]).toMatchObject({
      place: "offline",
      mode: null,
    });
  });
});

describe("the second tab and the model", () => {
  it("shows A session is in progress and leaves when the slot frees", async () => {
    const user = userEvent.setup();
    const environment = fakeEnvironment();
    renderSession(DEVICE, environment, { anotherSessionActive: true });

    expect(await screen.findByRole("heading", { name: "A session is in progress" })).toBeVisible();
    expect(screen.getByText(/another tab or on another device/)).toBeVisible();

    act(() => environment.emitSlotChanged(false));
    expect(await screen.findByRole("heading", { name: "Ready when you are" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Start" }));
    expect(await screen.findByText(/What's your plan\?/)).toBeVisible();
  });
});

describe("Buddy's window", () => {
  const clock = { totalSeconds: 1500, leftSeconds: 742, state: "running" as const };

  it("shows the goal on one line and End", () => {
    render(
      <BuddyWindow
        clock={clock}
        goal="Pay the electricity bill"
        look={{ kind: "eri" }}
        status="calm"
      />,
    );
    const goal = screen.getByText("Pay the electricity bill");
    expect(goal).toHaveAttribute("title", "Pay the electricity bill");
    expect(goal).toHaveClass("bw__goal");
    expect(screen.getByRole("button", { name: "End" })).toBeVisible();
    expect(screen.getByRole("timer")).toHaveTextContent("12:22");
  });

  it("puts the nudge in the goal's place", () => {
    render(
      <BuddyWindow clock={clock} goal="Pay the electricity bill" nudge="drift" status="talking" />,
    );
    expect(screen.getByText("Looks like you've drifted. Still on it?")).toBeVisible();
    expect(screen.getByText("Pay the electricity bill")).toBeVisible();
  });

  it("shows the issue line while Buddy tries again", () => {
    render(<BuddyWindow clock={clock} goal="Pay the bill" status="issue" />);
    expect(screen.getByText("Having an issue. Trying again.")).toBeVisible();
  });

  it("shows Buddy's live caption in the goal's place", () => {
    render(
      <BuddyWindow
        caption="So that's the plan."
        clock={clock}
        goal="Pay the electricity bill"
        status="talking"
      />,
    );
    const caption = screen.getByText("So that's the plan.");
    expect(caption).toHaveClass("bw__say");
    expect(caption).toHaveAttribute("data-caption", "true");
  });
});
