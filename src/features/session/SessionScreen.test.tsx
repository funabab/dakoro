import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeAwardEngine, SAMPLE_AWARDS } from "#test/award-fakes";
import { FakeAudio } from "#test/fake-audio";
import { resetTestModelLoader, setTestModelStatus, testModelLoader } from "#test/model-status";
import {
  createFakeSessionEnvironment,
  type FakeSessionEnvironment,
  fakeSessionConfig,
} from "#test/session-fakes";
import type { EarnedAward } from "../awards/AwardBadge";
import { DEFAULT_SETTINGS } from "../settings/settings";
import { BuddyWindow } from "./BuddyWindow";
import { DEFAULT_SESSION_CONFIG } from "./machine/config";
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

// The real module owns the app's model loader, which reaches for Gemini Nano
// and the voice model; the screen only asks it to load and to hold.
vi.mock(
  "../shell/model-status",
  async () => (await import("#test/model-status")).modelStatusModule,
);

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
  resetTestModelLoader();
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

    // Only the countdown's interval: other parts of the screen (or another
    // test in the same worker) may hold an unrelated timeout.
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      const clear = vi.spyOn(globalThis, "clearInterval");
      const baseline = vi.getTimerCount();
      fireEvent.click(screen.getByRole("button", { name: "Say it" }));
      expect(screen.getByText("Listening")).toBeVisible();
      const during = vi.getTimerCount();
      expect(during).toBeGreaterThan(baseline);

      act(() => environment.speech.emitListening(false));

      expect(screen.queryByText("Listening")).toBeNull();
      // The countdown's interval is cleared. Counting every timer in the
      // worker is not reliable: unrelated ones can be pending.
      expect(clear).toHaveBeenCalled();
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
    // End before the session starts closes it without a record (PRD 9.4).
    const end = await screen.findByRole("button", { name: "End" });
    expect(end).toBeVisible();
    await user.click(end);
    expect(await screen.findByRole("heading", { name: "Session closed" })).toBeVisible();
    expect(environment.captions.getSnapshot()).toEqual({ text: "", live: false });
    hold.resolve();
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
    expect(await screen.findByRole("heading", { name: "Session closed" })).toBeVisible();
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

  it("closes Buddy's window when the session is finished, not before", async () => {
    const environment = fakeEnvironment({
      pip: true,
      judge: { verdict: "done", summary: "You worked through the bill." },
    });
    const user = await reachWatching(environment);
    await user.click(screen.getByRole("button", { name: "Open Buddy window" }));
    expect(environment.pip.isOpen()).toBe(true);

    await user.click(screen.getByRole("button", { name: "End" }));
    await screen.findByRole("button", { name: "Done" });

    await waitFor(() => expect(environment.pip.isOpen()).toBe(false));
    expect(environment.pip.closeEvents).toBe(1);
  });

  it("ends when the share stops, saves the outcome and congratulates", async () => {
    const environment = fakeEnvironment({
      judge: { verdict: "done", summary: "You worked through the bill." },
      nano: {
        keyNames: JSON.stringify({ keyNames: [...DEVICE.keyNames] }),
        buddy: ["You did it. Bill paid."],
      },
    });
    await reachWatching(environment);

    act(() => environment.emitShareStopped());

    expect(await screen.findByText("You did it. Bill paid.")).toBeVisible();
    await waitFor(() => expect(environment.persistenceRecords.finishes).toHaveLength(1));
    expect(environment.persistenceRecords.finishes[0]).toMatchObject({
      goal: DEVICE.goal,
      place: "on-screen",
      outcome: "completed",
      completionSource: "buddy",
    });
    expect(await screen.findByRole("button", { name: "Done" })).toBeVisible();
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
      await screen.findByRole("button", { name: "Done" });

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
    // The stage keeps its heading through the end flow; focus lands there
    // while Buddy thinks, before the end prompt's controls appear.
    expect(await screen.findByRole("heading", { name: "Session with Buddy" })).toHaveFocus();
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

describe("the end flow", () => {
  async function reachWatching(
    environment: FakeSessionEnvironment,
    extra: Partial<Parameters<typeof SessionScreen>[0]> = {},
  ) {
    const user = userEvent.setup();
    renderSession(DEVICE, environment, extra);
    await screen.findByRole("heading", { name: "Session with Buddy" });
    await user.click(screen.getByRole("button", { name: "Skip" }));
    await screen.findByRole("button", { name: "Share screen" });
    await user.click(screen.getByRole("button", { name: "Share screen" }));
    await screen.findByRole("button", { name: "Open Buddy window" });
    return user;
  }

  it("asks Did you finish when the judge could not tell, then completes on Yes", async () => {
    const user = userEvent.setup();
    const environment = fakeEnvironment({
      judge: { verdict: "unclear", summary: "The screen was mostly still." },
      nano: {
        keyNames: JSON.stringify({ keyNames: [...DEVICE.keyNames] }),
        buddy: ["Well done, you finished."],
      },
    });
    await reachWatching(environment);

    act(() => environment.emitShareStopped());
    expect(
      await screen.findByText(/I couldn't confirm whether you finished\. Did you finish\?/),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Yes" }));

    expect(await screen.findByText("Well done, you finished.")).toBeVisible();
    await waitFor(() => expect(environment.persistenceRecords.finishes).toHaveLength(1));
    expect(environment.persistenceRecords.finishes[0]).toMatchObject({
      outcome: "completed",
      completionSource: "user",
      verdict: "unclear",
    });
  });

  it("explains what Buddy saw, asks what got in the way, then offers Continue", async () => {
    const user = userEvent.setup();
    const environment = fakeEnvironment({
      judge: { verdict: "not-done", summary: "I saw the bill page, then YouTube." },
      nano: {
        keyNames: JSON.stringify({ keyNames: [...DEVICE.keyNames] }),
        buddy: ["A missing login code, that happens. Want to keep going?"],
      },
    });
    await reachWatching(environment);

    // A few minutes of the screen for the "what Buddy saw" strip.
    act(() => environment.emitFrame("off-task"));
    clockNow = 6 * 60_000;
    act(() => environment.emitFrame("on-task"));
    clockNow = 9 * 60_000;

    // End early, so the next step is Continue rather than Extend.
    await user.click(screen.getByRole("button", { name: "End" }));
    expect(
      await screen.findByText(/I saw the bill page, then YouTube\. Did you actually finish/),
    ).toBeVisible();
    expect(screen.getByRole("img", { name: /What Buddy saw/ })).toBeVisible();

    await user.click(screen.getByRole("button", { name: "No" }));
    expect(await screen.findByText("What got in the way?")).toBeVisible();
    await user.type(
      screen.getByRole("textbox", { name: "What got in the way" }),
      "The login code never arrived.",
    );
    await user.click(screen.getByRole("button", { name: "Send" }));

    expect(await screen.findByText(/A missing login code, that happens\./)).toBeVisible();
    expect(screen.getByText(/Want to keep going\? You have \d+ minutes left\./)).toBeVisible();
    await user.click(screen.getByRole("button", { name: /^Continue/ }));

    // Continue asks for the whole screen again before it resumes: a re-share
    // line with the time left, not the first intro or the full 25:00 clock.
    expect(
      await screen.findByText(
        "Share your whole screen again and we'll pick up with 16 minutes left.",
      ),
    ).toBeVisible();
    expect(screen.queryByText(/What's your plan\?/)).toBeNull();
    expect(screen.queryByText(/Hi, I'm Buddy/)).toBeNull();
    expect(screen.getByRole("timer")).toHaveTextContent("16:00");
    expect(screen.getByRole("button", { name: "Share screen" })).toBeVisible();
    expect(screen.getByRole("button", { name: "End" })).toBeVisible();
  });

  it("celebrates the session's awards, then reminds a guest to sign in", async () => {
    const user = userEvent.setup();
    const awards = createFakeAwardEngine({ session: SAMPLE_AWARDS.slice(0, 1) });
    const environment = fakeEnvironment({
      judge: { verdict: "done", summary: "You finished the bill." },
      nano: {
        keyNames: JSON.stringify({ keyNames: [...DEVICE.keyNames] }),
        buddy: ["You did it. Bill paid."],
      },
    });
    renderSession(DEVICE, environment, { awards, guest: true });
    await screen.findByRole("heading", { name: "Session with Buddy" });
    await user.click(screen.getByRole("button", { name: "Skip" }));
    await user.click(await screen.findByRole("button", { name: "Share screen" }));
    await screen.findByRole("button", { name: "Open Buddy window" });

    act(() => environment.emitShareStopped());
    expect(await screen.findByText("You did it. Bill paid.")).toBeVisible();
    await user.click(await screen.findByRole("button", { name: "Done" }));

    expect(await screen.findByText("1 new award")).toBeVisible();
    expect(screen.getByText("First Anchor")).toBeVisible();
    expect(awards.sessionCalls).toHaveLength(1);
    // The moment is the sighting: the dashboard must not celebrate it again.
    expect(awards.seenCalls).toEqual([["first-anchor"]]);

    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(
      await screen.findByText("This session is saved in this browser only. Sign in to keep it."),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Sign in with Google" })).toBeEnabled();
  });

  it("ends with a technical issue when the model cannot be reloaded", async () => {
    const environment = fakeEnvironment({
      nano: {
        keyNames: JSON.stringify({ keyNames: [...DEVICE.keyNames] }),
        reload: false,
      },
    });
    const awards = createFakeAwardEngine();
    await reachWatching(environment, { awards });

    act(() => environment.emitModelLost("The on-device model went away."));
    expect(
      await screen.findByText(
        "A technical issue stopped this session. It won't count against you.",
      ),
    ).toBeVisible();
    expect(await screen.findByRole("button", { name: "Back to dashboard" })).toBeVisible();
    expect(environment.persistenceRecords.finishes[0]).toMatchObject({
      outcome: "technical-issue",
    });
    expect(environment.persistenceRecords.finishes[0]?.technicalIssue).toContain("reload failed");
    // It earns nothing, so no awards are evaluated, but it is still logged
    // in the activity log as a technical issue (PRD 9.12).
    await waitFor(() => expect(awards.logCalls).toHaveLength(1));
    expect(awards.sessionCalls).toEqual([]);
  });

  it("asks Did you finish instead of judging when the network is off", async () => {
    const environment = fakeEnvironment();
    environment.judge = async () => {
      throw new Error("The judge could not be reached.");
    };
    await reachWatching(environment);

    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    expect(await screen.findByText(/This session saves when you're back/)).toBeVisible();

    act(() => environment.emitShareStopped());
    expect(
      await screen.findByText("I can't check this one while you're offline. Did you finish?"),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Yes" })).toBeVisible();
  });

  it("saves once the network returns after an offline save failure", async () => {
    const environment = fakeEnvironment({
      judge: { verdict: "done", summary: "You finished the bill." },
      nano: {
        keyNames: JSON.stringify({ keyNames: [...DEVICE.keyNames] }),
        buddy: ["You did it. Bill paid."],
      },
    });
    const finish = environment.persistence.finish;
    let attempts = 0;
    environment.persistence.finish = async (record) => {
      attempts += 1;
      if (attempts === 1) {
        throw Object.assign(new Error("The network is offline."), { code: "unavailable" });
      }
      return finish(record);
    };
    await reachWatching(environment);

    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    await screen.findByText(/This session saves when you're back/);
    act(() => environment.emitShareStopped());

    expect(await screen.findByText(/I'll save this as soon as you're back online/)).toBeVisible();
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    await waitFor(() => expect(environment.persistenceRecords.finishes).toHaveLength(1));
    expect(await screen.findByRole("button", { name: "Done" })).toBeVisible();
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

describe("the account's settings (PRD 9.4, 9.15)", () => {
  it("starts the music from the account's default, at its volume", async () => {
    FakeAudio.made = [];
    vi.stubGlobal("Audio", FakeAudio);
    try {
      const user = userEvent.setup();
      renderSession(DEVICE, fakeEnvironment(), {
        account: { ...DEFAULT_SETTINGS, music: true, musicVolume: 70, musicTrack: "guitar" },
      });
      await screen.findByRole("heading", { name: "Session with Buddy" });
      await user.click(screen.getByRole("button", { name: "Skip" }));
      await user.click(await screen.findByRole("button", { name: "Share screen" }));
      await screen.findByRole("button", { name: "Open Buddy window" });

      // No press on the music control: the default is already on.
      await waitFor(() => expect(FakeAudio.made.some((audio) => !audio.paused)).toBe(true));
      expect(screen.getByRole("button", { name: "Calming music" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(FakeAudio.made.some((audio) => audio.src.includes("guitar"))).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("leaves the music off unless the account turned it on", async () => {
    renderSession(DEVICE, fakeEnvironment());
    await screen.findByRole("heading", { name: "Session with Buddy" });
    expect(screen.getByRole("button", { name: "Calming music" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("has no mic for an account that turned voice input off, even with the pack here", async () => {
    renderSession(DEVICE, fakeEnvironment(), {
      account: { ...DEFAULT_SETTINGS, voiceInput: "off" },
    });
    await screen.findByRole("heading", { name: "Session with Buddy" });
    expect(screen.queryByRole("button", { name: "Say it" })).toBeNull();
    // Buddy only mentions the input that is available (PRD 9.4).
    expect(screen.getByText(/Type it in the message box\./)).toBeVisible();
  });

  /** An awards check that answers only when the test says so. */
  function slowAwards(list: readonly EarnedAward[]) {
    const awards = createFakeAwardEngine({ session: list });
    const gate = deferred();
    const answer = awards.session.bind(awards);
    awards.session = async (sessionId) => {
      const earned = await answer(sessionId);
      await gate.promise;
      return earned;
    };
    return { awards, answer: gate.resolve };
  }

  async function endCompleted(extra: Partial<Parameters<typeof SessionScreen>[0]>) {
    const user = userEvent.setup();
    const environment = fakeEnvironment({
      judge: { verdict: "done", summary: "You finished the bill." },
      nano: {
        keyNames: JSON.stringify({ keyNames: [...DEVICE.keyNames] }),
        buddy: ["You did it. Bill paid."],
      },
    });
    renderSession(DEVICE, environment, extra);
    await screen.findByRole("heading", { name: "Session with Buddy" });
    await user.click(screen.getByRole("button", { name: "Skip" }));
    await user.click(await screen.findByRole("button", { name: "Share screen" }));
    await screen.findByRole("button", { name: "Open Buddy window" });
    act(() => environment.emitShareStopped());
    expect(await screen.findByText("You did it. Bill paid.")).toBeVisible();
    return user;
  }

  it("keeps Done in place while the record saves and the awards are checked (review)", async () => {
    const { awards, answer } = slowAwards(SAMPLE_AWARDS.slice(0, 1));
    const user = await endCompleted({ awards });

    const done = await screen.findByRole("button", { name: "Done" });
    // The check has started and has not answered: Done is not swapped for a
    // progress line, and it is the same button afterwards.
    await waitFor(() => expect(awards.sessionCalls).toHaveLength(1));
    expect(screen.getByRole("button", { name: "Done" })).toBe(done);
    expect(screen.queryByText("Checking for new awards")).toBeNull();

    await act(async () => answer());
    expect(screen.getByRole("button", { name: "Done" })).toBe(done);
    expect(screen.queryByText("Checking for new awards")).toBeNull();

    await user.click(done);
    expect(await screen.findByText("1 new award")).toBeVisible();
  });

  it("waits for the awards when Done is pressed before the check has answered", async () => {
    const { awards, answer } = slowAwards(SAMPLE_AWARDS.slice(0, 1));
    const user = await endCompleted({ awards });

    await user.click(await screen.findByRole("button", { name: "Done" }));
    // Only a press shows the progress line.
    expect(await screen.findByText("Checking for new awards")).toBeVisible();
    expect(screen.queryByText("1 new award")).toBeNull();

    await act(async () => answer());
    expect(await screen.findByText("1 new award")).toBeVisible();
  });

  it("shows Buddy thinking, never an empty bubble, while its voice gets the first line ready (review)", async () => {
    const user = userEvent.setup();
    const environment = fakeEnvironment({
      judge: { verdict: "done", summary: "You finished the bill." },
      nano: {
        keyNames: JSON.stringify({ keyNames: [...DEVICE.keyNames] }),
        buddy: ["You did it. Bill paid."],
      },
      // The voice holds each line until the test starts it, as a cold voice
      // model does for many seconds.
      voice: { manual: true },
    });
    const view = renderSession(DEVICE, environment);
    await screen.findByRole("heading", { name: "Session with Buddy" });
    await user.click(screen.getByRole("button", { name: "Skip" }));
    await user.click(await screen.findByRole("button", { name: "Share screen" }));
    await screen.findByRole("button", { name: "Open Buddy window" });

    act(() => environment.emitShareStopped());
    // The reply is live, but no word of it has been said yet.
    await waitFor(() =>
      expect(environment.captions.getSnapshot()).toEqual({ text: "", live: true }),
    );
    expect(screen.getByText("Buddy is thinking")).toBeInTheDocument();
    for (const bubble of view.container.querySelectorAll(".ses-bubble")) {
      expect(bubble.textContent?.trim()).not.toBe("");
    }
    expect(screen.queryByRole("button", { name: "Done" })).toBeNull();

    act(() => environment.voice.playNext());
    act(() => environment.voice.playNext());
    expect(await screen.findByText("You did it. Bill paid.")).toBeVisible();
    expect(screen.queryByText("Buddy is thinking")).toBeNull();
  });

  it("keeps Buddy's words back until they are said when captions are off", async () => {
    const user = userEvent.setup();
    const environment = fakeEnvironment({
      nano: {
        keyNames: JSON.stringify({ keyNames: [...DEVICE.keyNames] }),
        buddy: "Nice plan. Go get lesson 4.",
        stream: { chunks: ["Nice plan. ", "Go get lesson 4. "] },
      },
      voice: { manual: true },
    });
    renderSession(DEVICE, environment, { account: { ...DEFAULT_SETTINGS, captions: false } });
    await screen.findByRole("heading", { name: "Session with Buddy" });
    await user.type(screen.getByRole("textbox", { name: "Your plan" }), "read chapter 4");
    await user.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(environment.spoken).toEqual(["Nice plan.", "Go get lesson 4."]));

    // The first line is playing: with captions on it would be on screen now.
    act(() => environment.voice.playNext());
    await waitFor(() => expect(environment.captions.getSnapshot().live).toBe(true));
    expect(screen.queryByText("Nice plan.")).toBeNull();
    expect(screen.getByText("Buddy is thinking")).toBeInTheDocument();

    // Once Buddy has said it all, the words stay as the record of the turn.
    act(() => environment.voice.playNext());
    act(() => environment.voice.playNext());
    expect(await screen.findByText("Nice plan. Go get lesson 4.")).toBeVisible();
  });

  it("keeps the settings it started with when they change mid-session", async () => {
    const environment = fakeEnvironment();
    const view = renderSession(DEVICE, environment);
    await screen.findByRole("heading", { name: "Session with Buddy" });
    expect(screen.getByRole("button", { name: "Say it" })).toBeVisible();

    // Settings changed in another tab apply from the next session (PRD 9.4).
    view.rerender(
      <SessionScreen
        account={{ ...DEFAULT_SETTINGS, voiceInput: "off", music: true }}
        config={CONFIG}
        createEnvironment={factoryFor(environment)}
        handoff={{ kind: "setup", setup: DEVICE }}
      />,
    );
    expect(screen.getByRole("button", { name: "Say it" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Calming music" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });
});

describe("the models during a session (PRD 9.10)", () => {
  it("loads them at the start and holds them until the session leaves", async () => {
    const release = vi.fn();
    testModelLoader.hold.mockReturnValue(release);
    const view = renderSession(DEVICE, fakeEnvironment());
    await screen.findByRole("heading", { name: "Session with Buddy" });

    // A routine join has no setup step, so the session itself asks.
    expect(testModelLoader.ensure).toHaveBeenCalledTimes(1);
    expect(testModelLoader.hold).toHaveBeenCalledTimes(1);
    expect(release).not.toHaveBeenCalled();

    view.unmount();
    await waitFor(() => expect(release).toHaveBeenCalledTimes(1));
  });

  it("shows a loading state, never an error, while they load", async () => {
    setTestModelStatus("loading");
    renderSession(DEVICE, fakeEnvironment());
    await screen.findByRole("heading", { name: "Session with Buddy" });
    expect(screen.getByText("Getting Buddy ready on this computer")).toBeVisible();

    act(() => setTestModelStatus("ready"));
    expect(await screen.findByRole("textbox", { name: "Your plan" })).toBeVisible();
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
