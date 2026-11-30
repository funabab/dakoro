import { AnchorIcon, CheckListIcon, ComputerCheckIcon } from "@hugeicons/core-free-icons";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { switchToExistingAccount, upgradeGuestToGoogle } from "../auth/actions";
import type { EarnedAward } from "../awards/AwardBadge";
import { EndScreen, type EndScreenProps } from "./EndScreen";
import { DEFAULT_SESSION_CONFIG, DEFAULT_SESSION_SETTINGS } from "./machine/config";
import type { SessionContext } from "./machine/types";
import { createWatchProgress } from "./machine/watching";

vi.mock("../auth/actions", () => ({
  upgradeGuestToGoogle: vi.fn(),
  switchToExistingAccount: vi.fn(),
}));

const CREDENTIAL = {
  providerId: "google.com",
  signInMethod: "google.com",
  toJSON: () => ({}),
};

const SETUP = {
  goal: "Pay the electricity bill",
  where: "device" as const,
  minutes: 25,
  mode: "focused" as const,
  keyNames: ["electricity bill"],
};

const CLOCK = { totalSeconds: 1500, leftSeconds: 0, state: "stopped" as const };

afterEach(cleanup);

beforeEach(() => {
  vi.mocked(upgradeGuestToGoogle).mockReset();
  vi.mocked(switchToExistingAccount).mockReset();
});

function context(overrides: Partial<SessionContext> = {}): SessionContext {
  return {
    config: DEFAULT_SESSION_CONFIG,
    settings: DEFAULT_SESSION_SETTINGS,
    attention: { tabVisible: true, pipOpen: false },
    goal: SETUP.goal,
    keyNames: [...SETUP.keyNames],
    place: "on-screen",
    mode: "focused",
    durationMinutes: 25,
    routineOccurrenceId: null,
    online: true,
    anotherSessionActive: false,
    setupProblem: null,
    shareProblem: null,
    shareLost: false,
    plan: null,
    planGiven: false,
    buddyReply: null,
    sessionId: "session-1",
    startedAt: 0,
    plannedMs: 25 * 60_000,
    remainingMs: 0,
    activeSince: null,
    extensionsMinutes: [],
    log: [
      { kind: "start", at: 0 },
      { kind: "off-task", at: 6 * 60_000 },
      { kind: "on-task", at: 15 * 60_000 },
      { kind: "idle-start", at: 18 * 60_000 },
      { kind: "idle-end", at: 20 * 60_000 },
      { kind: "end", at: 25 * 60_000, reason: "time-up" },
    ],
    endReason: "time-up",
    technicalIssue: null,
    modelIssueReason: null,
    watch: createWatchProgress("focused"),
    question: null,
    verdict: null,
    judgeSummary: null,
    completionSource: null,
    whatGotInTheWay: null,
    encouragement: null,
    congratulation: null,
    extensionMaxMinutes: 60,
    extensionDefaultMinutes: 10,
    canExtend: true,
    endPromptReminded: false,
    outcome: null,
    saveError: null,
    saveAttempts: 0,
    saveGaveUp: false,
    ...overrides,
  };
}

const AWARDS: readonly EarnedAward[] = [
  {
    id: "first-anchor",
    title: "First Anchor",
    tier: "one-off",
    icon: AnchorIcon,
    detail: "Your first session",
  },
  {
    id: "game-plan",
    title: "Game Plan",
    tier: "one-off",
    icon: CheckListIcon,
    detail: "You planned first",
  },
  {
    id: "screen-time",
    title: "Screen Time, Well Spent",
    tier: "one-off",
    icon: ComputerCheckIcon,
    detail: "25 focused minutes",
  },
];

function renderEnd(overrides: Partial<SessionContext>, props: Partial<EndScreenProps> = {}) {
  const handlers = {
    onDidFinish: vi.fn(),
    onFinishedAnyway: vi.fn(),
    onWhatGotInTheWay: vi.fn(),
    onExtend: vi.fn(),
    onContinue: vi.fn(),
    onEnd: vi.fn(),
    onDone: vi.fn(),
    onAwardsContinue: vi.fn(),
    onGuestLater: vi.fn(),
    onBack: vi.fn(),
    onRetrySave: vi.fn(),
    voice: {
      listening: false,
      start: vi.fn(),
      stop: vi.fn(),
      cancel: vi.fn(),
    },
  };
  render(
    <EndScreen
      awards={[]}
      awardsLoading={false}
      clock={CLOCK}
      context={context(overrides)}
      online={overrides.online ?? true}
      phase="awaiting"
      setup={SETUP}
      step="message"
      title="Session with Buddy"
      voiceReady
      {...handlers}
      {...props}
    />,
  );
  return handlers;
}

describe("the end flow", () => {
  it("shows Buddy thinking while the judge reads the session", () => {
    renderEnd({}, { phase: "judging" });
    expect(screen.getByText("Buddy is thinking")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
  });

  it("shows the streamed congratulation as its voice starts it", () => {
    renderEnd(
      { outcome: "completed", congratulation: null },
      { phase: "congratulating", caption: "You did it." },
    );
    expect(screen.getByText("You did it.")).toBeVisible();
    expect(screen.queryByText("Buddy is thinking")).toBeNull();
    // The save has not settled, so there is no way out yet (PRD 9.7).
    expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
  });

  it("holds the settled line while its audio is still queued", () => {
    renderEnd(
      { outcome: "completed", congratulation: "You did it. Bill paid." },
      { phase: "saving", caption: "You did it." },
    );
    expect(screen.getByText("You did it.")).toBeVisible();
    expect(screen.queryByText("You did it. Bill paid.")).toBeNull();
  });

  it("congratulates on a completed session and offers Done", () => {
    renderEnd(
      { outcome: "completed", congratulation: "You did it. Bill paid." },
      { phase: "finished", step: "message" },
    );
    expect(screen.getByText("You did it. Bill paid.")).toBeVisible();
    expect(screen.getByRole("img", { name: "Completed" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Done" })).toBeVisible();
  });

  it("asks Did you finish? when the verdict is unclear", async () => {
    const user = userEvent.setup();
    const handlers = renderEnd({ question: "did-finish", verdict: "unclear" });
    expect(screen.getByText(/I couldn't confirm whether you finished/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Yes" }));
    expect(handlers.onDidFinish).toHaveBeenCalledWith(true);
  });

  it("asks Did I get it wrong? with what Buddy saw when the task is not done", async () => {
    const user = userEvent.setup();
    const handlers = renderEnd({
      question: "did-i-get-it-wrong",
      verdict: "not-done",
      judgeSummary: "I saw the bill page, then YouTube.",
    });
    expect(screen.getByText(/I saw the bill page, then YouTube/)).toBeVisible();
    expect(screen.getByRole("img", { name: /What Buddy saw/ })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "No" }));
    expect(handlers.onFinishedAnyway).toHaveBeenCalledWith(false);
  });

  it("asks what got in the way and sends the answer", async () => {
    const user = userEvent.setup();
    const handlers = renderEnd({ question: "what-got-in-the-way" });
    expect(screen.getByText("What got in the way?")).toBeVisible();
    await user.type(screen.getByRole("textbox", { name: "What got in the way" }), "A login code");
    await user.click(screen.getByRole("button", { name: "Send" }));
    expect(handlers.onWhatGotInTheWay).toHaveBeenCalledWith("A login code");
  });

  it("offers Extend with the duration picker and End", async () => {
    const user = userEvent.setup();
    const handlers = renderEnd({
      question: "extend-or-end",
      encouragement: "That's a real blocker, not you.",
    });
    expect(screen.getByText(/That's a real blocker, not you/)).toBeVisible();
    expect(screen.getByText(/Want to extend, or end here\?/)).toBeVisible();
    expect(screen.getByRole("slider", { name: "How much longer" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Extend" }));
    expect(handlers.onExtend).toHaveBeenCalledWith(10);
  });

  it("takes any whole minute from 1, so a two-minute extension is possible", async () => {
    const user = userEvent.setup();
    const handlers = renderEnd({
      question: "extend-or-end",
      encouragement: "That's a real blocker, not you.",
      extensionMaxMinutes: 7,
      extensionDefaultMinutes: 7,
    });
    const field = screen.getByRole("textbox", { name: "Minutes" });
    await user.clear(field);
    await user.type(field, "2");
    await user.click(screen.getByRole("button", { name: "Extend" }));
    expect(handlers.onExtend).toHaveBeenCalledWith(2);
  });

  it("offers Extend with the maximum when 1-4 minutes are left under the cap", async () => {
    const user = userEvent.setup();
    const handlers = renderEnd({
      question: "extend-or-end",
      encouragement: "That's a real blocker, not you.",
      extensionMaxMinutes: 3,
      extensionDefaultMinutes: 3,
    });
    expect(screen.queryByRole("slider", { name: "How much longer" })).toBeNull();
    expect(screen.getByRole("textbox", { name: "Minutes" })).toHaveValue("3 min");
    await user.click(screen.getByRole("button", { name: "Extend" }));
    expect(handlers.onExtend).toHaveBeenCalledWith(3);
  });

  it("only offers End when the session cap is reached", () => {
    renderEnd({
      question: "extend-or-end",
      canExtend: false,
      extensionMaxMinutes: 0,
      encouragement: "You've been at this for 4 hours.",
    });
    expect(screen.getByRole("button", { name: "End" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Extend" })).toBeNull();
    expect(screen.queryByRole("slider", { name: "How much longer" })).toBeNull();
  });

  it("offers Continue with the time left after ending early", async () => {
    const user = userEvent.setup();
    const handlers = renderEnd(
      {
        question: "continue-or-end",
        endReason: "ended-early",
        remainingMs: 7 * 60_000,
        encouragement: "That's okay. Want to keep going?",
      },
      { setup: { ...SETUP, where: "device" } as typeof SETUP },
    );
    const line = screen.getByText(/Want to keep going\? You have 7 minutes left\./);
    expect(line).toBeVisible();
    // One question at a time: the time left is a statement.
    expect(line.textContent?.match(/\?/g)).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: /^Continue/ }));
    expect(handlers.onContinue).toHaveBeenCalled();
  });

  it("closes a Not completed session with a statement, not a question", () => {
    renderEnd(
      {
        outcome: "not-completed",
        question: "continue-or-end",
        remainingMs: 16 * 60_000,
        encouragement: "That's okay. Want to keep going?",
      },
      { phase: "finished", step: "message" },
    );
    const line = screen.getByText("You've stopped here with 16 minutes left.");
    expect(line).toBeVisible();
    expect(line.textContent?.endsWith("?")).toBe(false);
    expect(screen.getByRole("button", { name: "Done" })).toBeVisible();
  });

  it("explains a technical issue and keeps it off the user's record", () => {
    renderEnd({ outcome: "technical-issue" }, { phase: "finished", step: "message" });
    expect(
      screen.getByText("A technical issue stopped this session. It won't count against you."),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Back to dashboard" })).toBeVisible();
  });

  it("shows the interruption line with the approved wording", () => {
    renderEnd({ outcome: "interrupted" }, { phase: "finished", step: "message" });
    expect(
      screen.getByText(
        "I didn't hear back, so I closed this session as interrupted. It doesn't count for or against you.",
      ),
    ).toBeVisible();
  });

  it("celebrates awards and continues", () => {
    renderEnd(
      { outcome: "completed", congratulation: "You did it." },
      { awards: AWARDS, phase: "finished", step: "awards" },
    );
    expect(screen.getByText("3 new awards")).toBeVisible();
    expect(screen.getByText("First Anchor")).toBeVisible();
    expect(screen.getByText("Game Plan")).toBeVisible();
    expect(screen.getByRole("button", { name: "Continue" })).toBeVisible();
  });

  it("reminds a guest to sign in, and Not now returns to the dashboard", async () => {
    const user = userEvent.setup();
    const handlers = renderEnd({ outcome: "completed" }, { phase: "finished", step: "guest" });
    expect(
      screen.getByText("This session is saved in this browser only. Sign in to keep it."),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Sign in with Google" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Not now" }));
    expect(handlers.onGuestLater).toHaveBeenCalled();
  });

  it("starts the same upgrade flow from the end screen, warning before a switch", async () => {
    const user = userEvent.setup();
    vi.mocked(upgradeGuestToGoogle).mockResolvedValueOnce({
      kind: "existing-account",
      credential: CREDENTIAL,
      email: "existing@example.com",
    });
    renderEnd({ outcome: "completed" }, { phase: "finished", step: "guest" });

    await user.click(screen.getByRole("button", { name: "Sign in with Google" }));

    expect(upgradeGuestToGoogle).toHaveBeenCalledTimes(1);
    const warning = await screen.findByRole("alertdialog");
    expect(warning).toHaveTextContent("This Google account already has Dakoro data");
    expect(warning).toHaveTextContent("existing@example.com");
    expect(switchToExistingAccount).not.toHaveBeenCalled();
  });

  it("offers a retry when the session could not be saved", () => {
    renderEnd(
      { outcome: "completed", congratulation: "You did it.", saveError: "Offline" },
      { phase: "saving", step: "message" },
    );
    expect(screen.getByText(/couldn't be saved yet/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Try saving again" })).toBeVisible();
  });

  it("says the session will save when the network returns", () => {
    renderEnd(
      { outcome: "completed", congratulation: "You did it.", saveError: "Offline", online: false },
      { phase: "saving", step: "message", online: false },
    );
    expect(screen.getByText(/I'll save this as soon as you're back online/)).toBeVisible();
  });
});
