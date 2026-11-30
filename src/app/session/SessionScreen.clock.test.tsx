import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createFakeSessionEnvironment, type FakeSessionEnvironment } from "~/lib/session/fakes";
import { fakeSessionConfig } from "./fake-session";
import { DEFAULT_SESSION_CONFIG } from "./machine/config";
import { SessionScreen } from "./SessionScreen";
import type { SessionSetup } from "./types";

interface RecordedClock {
  readonly setTimeout: ReturnType<typeof vi.fn>;
  readonly clearTimeout: ReturnType<typeof vi.fn>;
  readonly dispose: ReturnType<typeof vi.fn>;
  readonly delays: number[];
}

const clockMock = vi.hoisted(() => ({
  created: [] as RecordedClock[],
  page: [] as RecordedClock[],
}));

vi.mock("~/lib/session/worker-clock", async (importOriginal) => {
  const actual = await importOriginal<typeof import("~/lib/session/worker-clock")>();
  return {
    ...actual,
    createWorkerClock: () => {
      const delays: number[] = [];
      let nextId = 1;
      const clock: RecordedClock = {
        setTimeout: vi.fn((_callback: () => void, delayMs: number) => {
          delays.push(delayMs);
          return nextId++;
        }),
        clearTimeout: vi.fn(),
        dispose: vi.fn(),
        delays,
      };
      clockMock.created.push(clock);
      return clock;
    },
    createPageClock: () => {
      const delays: number[] = [];
      let nextId = 1;
      const clock: RecordedClock = {
        setTimeout: vi.fn((_callback: () => void, delayMs: number) => {
          delays.push(delayMs);
          return nextId++;
        }),
        clearTimeout: vi.fn(),
        dispose: vi.fn(),
        delays,
      };
      clockMock.page.push(clock);
      return clock;
    },
  };
});

vi.mock("@tanstack/react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-router")>();
  return {
    ...actual,
    useNavigate: () => () => undefined,
    useBlocker: () => ({
      status: "idle",
      proceed: () => undefined,
      reset: () => undefined,
    }),
  };
});

const DEVICE: SessionSetup = {
  goal: "Pay the electricity bill",
  where: "device",
  minutes: 25,
  mode: "focused",
  keyNames: ["electricity bill"],
};

const CONFIG = { ...fakeSessionConfig(DEFAULT_SESSION_CONFIG), idleNudgeSeconds: 120 };

function fakeEnvironment(): FakeSessionEnvironment {
  return createFakeSessionEnvironment({
    nano: { buddy: "So that's the plan." },
    speechQuality: "command",
  });
}

function renderSession(environment: FakeSessionEnvironment) {
  return render(
    <SessionScreen
      config={CONFIG}
      createEnvironment={(sink) => {
        environment.connect(sink);
        return environment;
      }}
      handoff={{ kind: "setup", setup: DEVICE }}
    />,
  );
}

afterEach(() => {
  cleanup();
  clockMock.created.length = 0;
  clockMock.page.length = 0;
});

describe("the session screen's timer clock", () => {
  it("gives the actor the Worker clock so its delays run there", async () => {
    const user = userEvent.setup();
    renderSession(fakeEnvironment());
    await screen.findByRole("heading", { name: "Session with Buddy" });
    const clock = clockMock.created[0];
    expect(clock).toBeDefined();

    await user.click(screen.getByRole("button", { name: "Skip" }));
    await user.click(await screen.findByRole("button", { name: "Share screen" }));
    await screen.findByRole("button", { name: "Open Buddy window" });

    // Time up and the idle nudge were scheduled on this clock, not the page's.
    expect(clock?.delays).toContain(25 * 60_000);
    expect(clock?.delays).toContain(120_000);
  });

  it("runs a fake scenario on the page clock a test's clock can drive", async () => {
    render(
      <SessionScreen
        config={CONFIG}
        handoff={{ kind: "setup", setup: DEVICE }}
        scenario="default"
      />,
    );
    await screen.findByRole("heading", { name: "Session with Buddy" });

    // Playwright's installed clock does not reach a Worker, so fake
    // scenarios keep their delays on the page (TECH-STACK 7.3).
    expect(clockMock.page).toHaveLength(1);
    expect(clockMock.created).toHaveLength(0);
  });

  it("disposes the Worker clock when the screen unmounts", async () => {
    const view = renderSession(fakeEnvironment());
    await screen.findByRole("heading", { name: "Session with Buddy" });
    const clock = clockMock.created[0];

    view.unmount();

    await waitFor(() => expect(clock?.dispose).toHaveBeenCalledOnce());
  });
});
