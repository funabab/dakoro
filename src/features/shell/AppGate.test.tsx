import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Outlet,
  type RouteComponent,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_BUDDY_PROFILE } from "../auth/buddy-profile";
import type { UserRecord } from "../auth/user-record";
import { NotFoundPage } from "../errors/NotFoundPage";
import type { OnboardingChecks, OnboardingStepId, PromptApiStatus } from "../onboarding/steps";
import { DEFAULT_SETTINGS, type Settings } from "../settings/settings";
import { AppGate, AppGateProvider, useAppGate } from "./AppGate";

const auth = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  return {
    current: {
      state: "signed-out" as string,
      user: null as { uid: string } | null,
      signInWithGoogle: vi.fn(),
      continueAsGuest: vi.fn(),
      signOutAccount: vi.fn(),
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    emit() {
      for (const listener of listeners) listener();
    },
  };
});

// `useSyncExternalStore` makes a sign-in re-render the tree the way the real
// provider does, so a test can move auth from loading to a signed-in account
// after the device checks have already settled.
vi.mock("../auth/AuthProvider", async () => {
  const { useSyncExternalStore } = await import("react");
  return { useAuth: () => useSyncExternalStore(auth.subscribe, () => auth.current) };
});
// The real reader pulls in Firebase and parses the environment at module
// load, which the unit CI job doesn't have. Every render injects a loader.
vi.mock("../auth/user-record", () => ({
  detectTimeZone: () => "Africa/Lagos",
  readUserRecord: vi.fn(),
  saveBuddyProfile: vi.fn(),
  saveSettings: vi.fn(),
  changeTimeZone: vi.fn(),
}));
// The gate also starts the model loader and the app-open checks for a
// signed-in account. Both reach for the device and Firestore, and both have
// their own tests; here they only record that the gate asked.
const loading = vi.hoisted(() => ({ settings: [] as unknown[], opens: [] as unknown[] }));
vi.mock("./model-status", () => ({
  useModelLoading: (settings: unknown) => {
    loading.settings.push(settings);
  },
  useModelStatus: () => "ready",
  appModelLoader: () => ({ ensure: async () => true, hold: () => () => undefined }),
}));
vi.mock("./app-open", () => ({
  useAppOpen: (options: unknown) => {
    loading.opens.push(options);
  },
}));

const BUDDY = {
  userName: "Ada",
  avatar: { kind: "dicebear", style: "bottts", seed: "dot" },
} as const;

function account({
  withBuddy = true,
  settings = {},
  ...rest
}: Omit<Partial<UserRecord>, "settings"> & {
  withBuddy?: boolean;
  settings?: Partial<Settings>;
} = {}): UserRecord {
  return {
    timeZone: "Africa/Lagos",
    createdAt: null,
    settings: { ...DEFAULT_SETTINGS, ...settings },
    zoneHistory: [],
    timeZoneChangedAt: null,
    ...(withBuddy ? { buddy: BUDDY } : {}),
    ...rest,
  };
}

function signInAs(uid: string, state: "guest" | "google" = "google") {
  act(() => {
    auth.current = { ...auth.current, state, user: { uid } };
    auth.emit();
  });
}

function Probe() {
  const gate = useAppGate();
  return (
    <div>
      <p data-testid="checks">{gate.checks.status}</p>
      <p data-testid="checking">{String(gate.checking)}</p>
      <p data-testid="step">{gate.step ? JSON.stringify(gate.step) : "none"}</p>
      <p data-testid="buddy">{gate.buddy?.userName ?? "none"}</p>
      <p data-testid="avatar">{gate.buddy ? JSON.stringify(gate.buddy.avatar) : "none"}</p>
      <p data-testid="theme">{gate.settings.theme}</p>
      <p data-testid="time-zone">{gate.timeZone}</p>
      <button onClick={() => gate.completeStep("nano-download")} type="button">
        Complete nano
      </button>
      <button onClick={() => gate.completeStep("buddy-setup")} type="button">
        Complete buddy
      </button>
      <button
        onClick={() => void gate.saveBuddy(DEFAULT_BUDDY_PROFILE).catch(() => undefined)}
        type="button"
      >
        Save Buddy
      </button>
      <button onClick={gate.retryChecks} type="button">
        Retry
      </button>
    </div>
  );
}

function checks(overrides: Partial<OnboardingChecks> = {}): OnboardingChecks {
  return {
    promptApi: async () => ({ kind: "ok", downloading: false }),
    missingSteps: async () => [],
    downloadNano: async () => undefined,
    downloadTextReader: async () => undefined,
    downloadVoiceModel: async () => undefined,
    installSpeechPack: async () => true,
    ...overrides,
  };
}

function renderGate({
  readAccount = async () => account(),
  writeAccount = async () => undefined,
  watchAccount,
  stepChecks = checks(),
}: {
  readAccount?: (uid: string) => Promise<UserRecord | null>;
  writeAccount?: (uid: string, profile: typeof DEFAULT_BUDDY_PROFILE) => Promise<void>;
  watchAccount?: (uid: string, onRecord: (record: UserRecord) => void) => () => void;
  stepChecks?: OnboardingChecks;
} = {}) {
  return render(
    <AppGateProvider
      checks={stepChecks}
      readAccount={readAccount}
      watchAccount={watchAccount}
      writeAccount={writeAccount}
    >
      <Probe />
    </AppGateProvider>,
  );
}

async function expectStep(step: string) {
  await waitFor(() => expect(screen.getByTestId("step")).toHaveTextContent(step));
}

/** A small route tree around the real AppGate, for the redirect behaviour. */
function renderGateRouter({
  initialPath = "/app",
  stepChecks = checks(),
  readAccount = async () => account(),
  dashboardComponent,
}: {
  initialPath?: string;
  stepChecks?: OnboardingChecks;
  readAccount?: (uid: string) => Promise<UserRecord | null>;
  dashboardComponent?: RouteComponent;
} = {}) {
  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const appRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/app",
    component: () => (
      <AppGateProvider checks={stepChecks} readAccount={readAccount}>
        <AppGate />
      </AppGateProvider>
    ),
  });
  const signInRoute = createRoute({
    getParentRoute: () => appRoute,
    path: "sign-in",
    // The real screen brings its own full-page layout and <main id="main">.
    component: () => (
      <main id="main" tabIndex={-1}>
        <h1 tabIndex={-1}>Sign in screen</h1>
      </main>
    ),
  });
  const dashboardRoute = createRoute({
    getParentRoute: () => appRoute,
    path: "dashboard",
    component: dashboardComponent ?? (() => <h1 tabIndex={-1}>Dashboard screen</h1>),
  });
  const onboardingRoute = createRoute({
    getParentRoute: () => appRoute,
    path: "onboarding/$step",
    component: function OnboardingStub() {
      const gate = useAppGate();
      // The real steps bring their own frame, including <main id="main">.
      return (
        <main id="main" tabIndex={-1}>
          <h1 tabIndex={-1}>Onboarding screen</h1>
          <button onClick={() => gate.completeStep("nano-download")} type="button">
            Complete nano
          </button>
        </main>
      );
    },
  });
  const routinesRoute = createRoute({
    getParentRoute: () => appRoute,
    path: "routines",
    component: () => <h1 tabIndex={-1}>Routines screen</h1>,
  });
  const notFoundRoute = createRoute({
    getParentRoute: () => appRoute,
    path: "$",
    component: () => <NotFoundPage inApp />,
  });

  const router = createRouter({
    routeTree: rootRoute.addChildren([
      appRoute.addChildren([
        signInRoute,
        dashboardRoute,
        onboardingRoute,
        routinesRoute,
        notFoundRoute,
      ]),
    ]),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
    scrollRestoration: false,
  });

  // Every path the gate actually lands on, in order: a redirect to Buddy
  // setup that is immediately corrected still shows up here.
  const paths: string[] = [];
  router.subscribe("onResolved", ({ toLocation }) => {
    paths.push(`${toLocation.pathname}${toLocation.searchStr}`);
  });

  const result = render(<RouterProvider router={router} />);
  return { ...result, router, paths };
}

beforeEach(() => {
  auth.current = {
    state: "signed-out",
    user: null,
    signInWithGoogle: vi.fn(),
    continueAsGuest: vi.fn(),
    signOutAccount: vi.fn(),
  };
});

afterEach(cleanup);

describe("AppGateProvider", () => {
  it("starts on the splash-equivalent state while the checks run", () => {
    renderGate();
    expect(screen.getByTestId("step")).toHaveTextContent("none");
  });

  it("sends a signed-out user to sign-in once auth and checks resolve", async () => {
    renderGate();
    await expectStep('{"kind":"sign-in"}');
  });

  it("shows a missing step, then the dashboard after completing it", async () => {
    signInAs("alice");
    renderGate({ stepChecks: checks({ missingSteps: async () => ["nano-download"] }) });

    await expectStep('{"kind":"onboarding","step":"nano-download"}');

    act(() => screen.getByRole("button", { name: "Complete nano" }).click());

    await expectStep('{"kind":"dashboard"}');
  });

  it("keeps the current screen up while Check again runs", async () => {
    signInAs("alice");
    let finishRetry: ((status: PromptApiStatus) => void) | undefined;
    const promptApi = vi
      .fn<OnboardingChecks["promptApi"]>()
      .mockResolvedValueOnce({ kind: "cannot-run", reasons: [] })
      .mockImplementationOnce(
        () =>
          new Promise<PromptApiStatus>((resolve) => {
            finishRetry = resolve;
          }),
      );

    renderGate({ stepChecks: checks({ promptApi }) });

    await expectStep('{"kind":"onboarding","step":"prompt-api"}');

    act(() => screen.getByRole("button", { name: "Retry" }).click());

    // No splash: the explaining screen stays up and can show a pending button.
    await waitFor(() => expect(screen.getByTestId("checking")).toHaveTextContent("true"));
    expect(screen.getByTestId("step")).toHaveTextContent("prompt-api");

    act(() => finishRetry?.({ kind: "ok", downloading: false }));

    await expectStep('{"kind":"dashboard"}');
    expect(screen.getByTestId("checking")).toHaveTextContent("false");
    expect(promptApi).toHaveBeenCalledTimes(2);
  });

  it("shows a check failure and retries on demand", async () => {
    const promptApi = vi
      .fn<OnboardingChecks["promptApi"]>()
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValue({ kind: "ok", downloading: false });

    renderGate({ stepChecks: checks({ promptApi }) });

    await waitFor(() => expect(screen.getByTestId("checks")).toHaveTextContent("error"));

    act(() => screen.getByRole("button", { name: "Retry" }).click());

    await waitFor(() => expect(screen.getByTestId("checks")).toHaveTextContent("ready"));
    expect(promptApi).toHaveBeenCalledTimes(2);
  });

  it("reads Buddy setup from the account, never from the device checks", async () => {
    signInAs("alice");
    renderGate({
      readAccount: async () => account({ withBuddy: true }),
      stepChecks: checks({ missingSteps: async () => ["buddy-setup"] }),
    });

    await expectStep('{"kind":"dashboard"}');
  });

  it("hands the account's recorded time zone to the app", async () => {
    signInAs("alice");
    renderGate({ readAccount: async () => account() });

    await expectStep('{"kind":"dashboard"}');
    expect(screen.getByTestId("time-zone")).toHaveTextContent("Africa/Lagos");
  });

  it("shows Buddy setup when the account has no Buddy fields, even if the device reports nothing", async () => {
    signInAs("alice");
    renderGate({ readAccount: async () => account({ withBuddy: false }) });

    await expectStep('{"kind":"onboarding","step":"buddy-setup"}');
  });

  it("writes Buddy's profile to the account before completing the step", async () => {
    const writeAccount = vi.fn(async () => undefined);
    signInAs("alice");
    renderGate({
      readAccount: async () => account({ withBuddy: false }),
      writeAccount,
    });

    await expectStep('{"kind":"onboarding","step":"buddy-setup"}');

    await act(async () => {
      screen.getByRole("button", { name: "Save Buddy" }).click();
      await Promise.resolve();
    });

    expect(writeAccount).toHaveBeenCalledWith("alice", DEFAULT_BUDDY_PROFILE);
    await expectStep('{"kind":"dashboard"}');
  });

  it("gives the dashboard the saved Buddy name without a reload", async () => {
    signInAs("alice");
    renderGate({
      readAccount: async () => account({ withBuddy: false }),
      writeAccount: async () => undefined,
    });

    await expectStep('{"kind":"onboarding","step":"buddy-setup"}');
    expect(screen.getByTestId("buddy")).toHaveTextContent("none");

    await act(async () => {
      screen.getByRole("button", { name: "Save Buddy" }).click();
      await Promise.resolve();
    });

    await expectStep('{"kind":"dashboard"}');
    // The dashboard reads the gate's buddy, not the record it would reload.
    expect(screen.getByTestId("buddy")).toHaveTextContent(DEFAULT_BUDDY_PROFILE.userName);
  });

  describe("a change made in another tab (review)", () => {
    /** The account record's listener, driven by the test. */
    function watcher() {
      const state: { uid: string | null; emit: (record: UserRecord) => void; stops: number } = {
        uid: null,
        emit: () => {
          throw new Error("Nothing is watching the account.");
        },
        stops: 0,
      };
      const watchAccount = (uid: string, onRecord: (record: UserRecord) => void) => {
        state.uid = uid;
        state.emit = onRecord;
        return () => {
          state.stops += 1;
        };
      };
      return { state, watchAccount };
    }
    const ROBOT = { kind: "dicebear", style: "bottts-neutral", seed: "zed" } as const;

    it("shows the new name, avatar and settings without a reload", async () => {
      const { state, watchAccount } = watcher();
      signInAs("alice");
      const view = renderGate({ watchAccount });
      await expectStep('{"kind":"dashboard"}');
      expect(state.uid).toBe("alice");
      expect(screen.getByTestId("avatar")).toHaveTextContent('"bottts"');

      act(() =>
        state.emit(
          account({
            buddy: { userName: "Tola", avatar: ROBOT },
            settings: { theme: "dark" },
          }),
        ),
      );

      expect(screen.getByTestId("buddy")).toHaveTextContent("Tola");
      expect(screen.getByTestId("avatar")).toHaveTextContent('"bottts-neutral"');
      expect(screen.getByTestId("theme")).toHaveTextContent("dark");
      await expectStep('{"kind":"dashboard"}');

      view.unmount();
      expect(state.stops).toBe(1);
    });

    it("keeps what this tab is still saving until its save is answered", async () => {
      const { state, watchAccount } = watcher();
      let finishWrite: () => void = () => undefined;
      const writeAccount = () =>
        new Promise<void>((resolve) => {
          finishWrite = resolve;
        });
      signInAs("alice");
      renderGate({ watchAccount, writeAccount });
      await expectStep('{"kind":"dashboard"}');

      // This tab is saving a profile; the server's older version arrives
      // meanwhile and must not take over.
      act(() => screen.getByRole("button", { name: "Save Buddy" }).click());
      act(() => state.emit(account({ buddy: { userName: "Older", avatar: ROBOT } })));
      expect(screen.getByTestId("buddy")).toHaveTextContent("Ada");

      await act(async () => finishWrite());
      expect(screen.getByTestId("buddy")).toHaveTextContent(DEFAULT_BUDDY_PROFILE.userName);
    });

    it("never fills in Buddy setup from another tab's profile", async () => {
      const { state, watchAccount } = watcher();
      signInAs("alice");
      renderGate({ watchAccount, readAccount: async () => account({ withBuddy: false }) });
      await expectStep('{"kind":"onboarding","step":"buddy-setup"}');

      act(() => state.emit(account({ buddy: { userName: "Tola", avatar: ROBOT } })));
      expect(screen.getByTestId("buddy")).toHaveTextContent("none");
      await expectStep('{"kind":"onboarding","step":"buddy-setup"}');
    });
  });

  it("keeps the step open when the Buddy write fails", async () => {
    signInAs("alice");
    renderGate({
      readAccount: async () => account({ withBuddy: false }),
      writeAccount: async () => {
        throw new Error("offline");
      },
    });

    await expectStep('{"kind":"onboarding","step":"buddy-setup"}');

    await act(async () => {
      screen.getByRole("button", { name: "Save Buddy" }).click();
      await Promise.resolve();
    });

    await expectStep('{"kind":"onboarding","step":"buddy-setup"}');
  });

  it("re-runs the checks and forgets session steps when another account signs in", async () => {
    const readAccount = vi.fn(async (uid: string) =>
      uid === "alice" ? account({ withBuddy: true }) : account({ withBuddy: false }),
    );
    const missingSteps = vi.fn(async () => ["nano-download"] as OnboardingStepId[]);
    const stepChecks = checks({ missingSteps });

    signInAs("alice");
    const { rerender } = renderGate({ readAccount, stepChecks });

    await expectStep('{"kind":"onboarding","step":"nano-download"}');
    expect(missingSteps).toHaveBeenCalledTimes(1);
    act(() => screen.getByRole("button", { name: "Complete nano" }).click());
    await expectStep('{"kind":"dashboard"}');

    // alice signs out and bob signs in on the same tab.
    signInAs("bob");
    rerender(
      <AppGateProvider checks={stepChecks} readAccount={readAccount}>
        <Probe />
      </AppGateProvider>,
    );

    await waitFor(() => expect(readAccount).toHaveBeenLastCalledWith("bob"));
    expect(missingSteps).toHaveBeenCalledTimes(2);
    // alice's in-session completion is gone; bob also has no Buddy fields yet.
    await expectStep('{"kind":"onboarding","step":"nano-download"}');
    act(() => screen.getByRole("button", { name: "Complete nano" }).click());
    await expectStep('{"kind":"onboarding","step":"buddy-setup"}');
  });

  it("keeps loading when auth resolves after the checks settled for no account", async () => {
    let finishRead: ((value: UserRecord | null) => void) | undefined;
    const readAccount = vi.fn(
      () =>
        new Promise<UserRecord | null>((resolve) => {
          finishRead = resolve;
        }),
    );

    renderGate({ readAccount });
    await expectStep('{"kind":"sign-in"}');

    signInAs("alice");
    await waitFor(() => expect(readAccount).toHaveBeenCalledWith("alice"));
    // The signed-out answers must never be paired with the new uid: Buddy
    // setup is only missing once this account's own read says so.
    expect(screen.getByTestId("step")).toHaveTextContent("none");

    act(() => finishRead?.(account({ withBuddy: true })));
    await expectStep('{"kind":"dashboard"}');
  });

  it("drops a failed account read into the retryable error state", async () => {
    signInAs("alice");
    const readAccount = vi
      .fn<(uid: string) => Promise<UserRecord | null>>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(account());

    renderGate({ readAccount });

    await waitFor(() => expect(screen.getByTestId("checks")).toHaveTextContent("error"));

    act(() => screen.getByRole("button", { name: "Retry" }).click());

    await waitFor(() => expect(screen.getByTestId("checks")).toHaveTextContent("ready"));
    expect(readAccount).toHaveBeenCalledTimes(2);
  });
});

/** Reads and changes the account's settings the way Settings does. */
function SettingsProbe({ onError }: { onError?: (error: unknown) => void }) {
  const gate = useAppGate();
  return (
    <div>
      <p data-testid="step">{gate.step ? JSON.stringify(gate.step) : "none"}</p>
      <p data-testid="theme">{gate.settings.theme}</p>
      <p data-testid="minutes">{gate.settings.defaultMinutes}</p>
      <p data-testid="voice-input">{gate.settings.voiceInput}</p>
      <p data-testid="zone">{gate.zone.zone}</p>
      <p data-testid="zone-in-force">{gate.timeZone}</p>
      <p data-testid="zone-history">{gate.zone.history.length}</p>
      <button
        onClick={() => void gate.saveSettings({ theme: "dark" }).catch((e) => onError?.(e))}
        type="button"
      >
        Dark
      </button>
      <button
        onClick={() => void gate.saveSettings({ defaultMinutes: 45 }).catch((e) => onError?.(e))}
        type="button"
      >
        Forty-five
      </button>
      <button
        onClick={() => void gate.changeTimeZone("Asia/Tokyo").catch((e) => onError?.(e))}
        type="button"
      >
        Tokyo
      </button>
    </div>
  );
}

describe("the account's settings in the gate (PRD 9.15)", () => {
  function renderSettings(
    props: Partial<React.ComponentProps<typeof AppGateProvider>> & {
      onError?: (error: unknown) => void;
    } = {},
  ) {
    const { onError, ...provider } = props;
    return render(
      <AppGateProvider checks={checks()} readAccount={async () => account()} {...provider}>
        <SettingsProbe onError={onError} />
      </AppGateProvider>,
    );
  }

  it("gives every screen the account's stored settings", async () => {
    signInAs("alice");
    renderSettings({
      readAccount: async () => account({ settings: { theme: "light", defaultMinutes: 45 } }),
    });
    await expectStep('{"kind":"dashboard"}');
    expect(screen.getByTestId("theme")).toHaveTextContent("light");
    expect(screen.getByTestId("minutes")).toHaveTextContent("45");
  });

  it("shows a change at once and writes the whole map to the account", async () => {
    const user = userEvent.setup();
    const writeSettings = vi.fn(async () => undefined);
    signInAs("alice");
    renderSettings({ writeSettings });
    await expectStep('{"kind":"dashboard"}');

    await user.click(screen.getByRole("button", { name: "Dark" }));
    expect(screen.getByTestId("theme")).toHaveTextContent("dark");
    await waitFor(() => expect(writeSettings).toHaveBeenCalledTimes(1));
    expect(writeSettings).toHaveBeenCalledWith("alice", { ...DEFAULT_SETTINGS, theme: "dark" });
  });

  it("puts the old value back, and only that one, when a save fails", async () => {
    const user = userEvent.setup();
    const onError = vi.fn();
    const writeSettings = vi
      .fn<(uid: string, settings: Settings) => Promise<void>>()
      .mockRejectedValueOnce(new Error("unavailable"))
      .mockResolvedValue(undefined);
    signInAs("alice");
    renderSettings({ writeSettings, onError });
    await expectStep('{"kind":"dashboard"}');

    await user.click(screen.getByRole("button", { name: "Dark" }));
    await user.click(screen.getByRole("button", { name: "Forty-five" }));
    await waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
    // The failed theme went back to the system; the later change stayed.
    await waitFor(() => expect(screen.getByTestId("theme")).toHaveTextContent("system"));
    expect(screen.getByTestId("minutes")).toHaveTextContent("45");
    await waitFor(() => expect(writeSettings).toHaveBeenCalledTimes(2));
  });

  it("saves in the order the changes were made", async () => {
    const user = userEvent.setup();
    const written: Settings[] = [];
    let release!: () => void;
    const first = new Promise<void>((resolve) => {
      release = resolve;
    });
    const writeSettings = vi.fn(async (_uid: string, settings: Settings) => {
      written.push(settings);
      if (written.length === 1) await first;
    });
    signInAs("alice");
    renderSettings({ writeSettings });
    await expectStep('{"kind":"dashboard"}');

    await user.click(screen.getByRole("button", { name: "Dark" }));
    await user.click(screen.getByRole("button", { name: "Forty-five" }));
    // The second write waits for the first to land.
    expect(writeSettings).toHaveBeenCalledTimes(1);
    release();
    await waitFor(() => expect(writeSettings).toHaveBeenCalledTimes(2));
    expect(written.at(-1)).toMatchObject({ theme: "dark", defaultMinutes: 45 });
  });

  it("leaves the speech step out for an account that skipped voice input", async () => {
    signInAs("alice");
    renderSettings({
      checks: checks({ missingSteps: async () => ["speech"] }),
      readAccount: async () => account({ settings: { voiceInput: "off" } }),
    });
    // The pack is missing in this browser, but the Skip follows the account.
    await expectStep('{"kind":"dashboard"}');
    expect(screen.getByTestId("voice-input")).toHaveTextContent("off");
  });

  it("leaves the voice step out for an account that skipped Buddy's voice", async () => {
    signInAs("alice");
    renderSettings({
      checks: checks({ missingSteps: async () => ["voice-download"] }),
      readAccount: async () => account({ settings: { speaksAloud: false } }),
    });
    // The model is missing in this browser, but a Skip turned speech off.
    await expectStep('{"kind":"dashboard"}');
  });

  it("still shows the voice step to an account whose Buddy speaks aloud", async () => {
    signInAs("alice");
    renderSettings({ checks: checks({ missingSteps: async () => ["voice-download"] }) });
    await expectStep('{"kind":"onboarding","step":"voice-download"}');
  });

  it("still shows the speech step to an account that wants voice input", async () => {
    signInAs("alice");
    renderSettings({ checks: checks({ missingSteps: async () => ["speech"] }) });
    await expectStep('{"kind":"onboarding","step":"speech"}');
  });

  it("changes the time zone from tomorrow: today finishes in the old zone", async () => {
    const user = userEvent.setup();
    const writeTimeZone = vi.fn(async (_uid: string, zone: string) => ({
      timeZone: zone,
      zoneHistory: [{ zone: "Africa/Lagos", until: Date.now() + 6 * 3_600_000 }],
    }));
    signInAs("alice");
    renderSettings({ writeTimeZone });
    await expectStep('{"kind":"dashboard"}');
    expect(screen.getByTestId("zone-in-force")).toHaveTextContent("Africa/Lagos");

    await user.click(screen.getByRole("button", { name: "Tokyo" }));
    await waitFor(() => expect(screen.getByTestId("zone")).toHaveTextContent("Asia/Tokyo"));
    expect(writeTimeZone).toHaveBeenCalledWith("alice", "Asia/Tokyo", expect.any(Number));
    expect(screen.getByTestId("zone-history")).toHaveTextContent("1");
    // Routines and the dashboard keep counting in Lagos until its midnight.
    expect(screen.getByTestId("zone-in-force")).toHaveTextContent("Africa/Lagos");
  });

  it("uses the new zone once the old zone's day has ended", async () => {
    signInAs("alice");
    renderSettings({
      readAccount: async () =>
        account({
          timeZone: "Asia/Tokyo",
          zoneHistory: [{ zone: "Africa/Lagos", until: Date.now() - 1000 }],
          timeZoneChangedAt: Date.now() - 86_400_000,
        }),
    });
    await expectStep('{"kind":"dashboard"}');
    expect(screen.getByTestId("zone-in-force")).toHaveTextContent("Asia/Tokyo");
  });

  it("reports a refused change and keeps the zone", async () => {
    const user = userEvent.setup();
    const onError = vi.fn();
    const writeTimeZone = vi.fn(async () => {
      throw new Error("too soon");
    });
    signInAs("alice");
    renderSettings({ writeTimeZone, onError });
    await expectStep('{"kind":"dashboard"}');

    await user.click(screen.getByRole("button", { name: "Tokyo" }));
    await waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId("zone")).toHaveTextContent("Africa/Lagos");
  });
});

describe("what the gate starts for a signed-in account", () => {
  it("loads the models and runs the app-open checks only inside the app", async () => {
    loading.settings.length = 0;
    loading.opens.length = 0;
    renderGateRouter();
    await screen.findByRole("heading", { name: "Sign in screen" });
    // Signed out: nothing loads before the account is known (PRD 9.2).
    expect(loading.settings.every((settings) => settings === null)).toBe(true);
    expect(loading.opens.every((open) => (open as { enabled: boolean }).enabled === false)).toBe(
      true,
    );

    signInAs("alice");
    await screen.findByRole("heading", { name: "Dashboard screen" });
    expect(loading.settings.at(-1)).toMatchObject({ modelLoading: "eager" });
    expect(loading.opens.at(-1)).toMatchObject({
      uid: "alice",
      timeZone: "Africa/Lagos",
      enabled: true,
    });
  });
});

describe("AppGate", () => {
  it("moves focus to the new screen's heading after a gate redirect", async () => {
    renderGateRouter();

    const heading = await screen.findByRole("heading", { name: "Sign in screen" });
    await waitFor(() => expect(heading).toHaveFocus());
  });

  it("leaves focus alone when the URL already shows the resolved screen", async () => {
    renderGateRouter({ initialPath: "/app/sign-in" });

    const heading = await screen.findByRole("heading", { name: "Sign in screen" });
    expect(heading).not.toHaveFocus();
  });

  it("moves focus again when a completed step hands over to the next screen", async () => {
    signInAs("alice");
    renderGateRouter({ stepChecks: checks({ missingSteps: async () => ["nano-download"] }) });

    const onboarding = await screen.findByRole("heading", { name: "Onboarding screen" });
    await waitFor(() => expect(onboarding).toHaveFocus());

    act(() => screen.getByRole("button", { name: "Complete nano" }).click());

    const dashboard = await screen.findByRole("heading", { name: "Dashboard screen" });
    await waitFor(() => expect(dashboard).toHaveFocus());
  });

  it("keeps the splash until the target route's chunk has loaded, then focuses its heading", async () => {
    signInAs("alice");
    let release: (() => void) | undefined;
    const loaded = new Promise<void>((resolve) => {
      release = resolve;
    });
    const DelayedDashboard = lazyRouteComponent(async () => {
      await loaded;
      return { default: () => <h1 tabIndex={-1}>Dashboard screen</h1> };
    });

    const { router } = renderGateRouter({
      initialPath: "/app/sign-in",
      stepChecks: checks({ missingSteps: async () => ["nano-download"] }),
      dashboardComponent: DelayedDashboard,
    });

    const onboarding = await screen.findByRole("heading", { name: "Onboarding screen" });
    await waitFor(() => expect(onboarding).toHaveFocus());

    act(() => screen.getByRole("button", { name: "Complete nano" }).click());

    // The URL changes at once, but the dashboard chunk is still loading.
    await waitFor(() => expect(router.state.location.pathname).toBe("/app/dashboard"));
    expect(router.state.resolvedLocation?.pathname).toBe("/app/onboarding/nano-download");
    expect(screen.getByText("Getting Dakoro ready…")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Dashboard screen" })).toBeNull();
    expect(document.activeElement).not.toBe(document.getElementById("main"));

    await act(async () => {
      release?.();
      await loaded;
    });

    const dashboard = await screen.findByRole("heading", { name: "Dashboard screen" });
    await waitFor(() => expect(dashboard).toHaveFocus());
  });

  it("keeps a shell destination instead of bouncing it to the dashboard", async () => {
    signInAs("alice");
    const { router } = renderGateRouter({ initialPath: "/app/routines" });

    expect(await screen.findByRole("heading", { name: "Routines screen" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/app/routines");
  });

  it("shows the 404 inside the shell for an unknown app URL", async () => {
    signInAs("alice");
    const { router } = renderGateRouter({ initialPath: "/app/not-a-page" });

    expect(
      await screen.findByRole("heading", { name: "This page isn't here" }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/app/not-a-page");
    expect(screen.getByRole("link", { name: "Back to dashboard" })).toHaveAttribute(
      "href",
      "/app/dashboard",
    );
  });

  it("sends a signed-out visitor from an unknown app URL to sign-in", async () => {
    const { router } = renderGateRouter({ initialPath: "/app/not-a-page" });

    expect(await screen.findByRole("heading", { name: "Sign in screen" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/app/sign-in");
  });

  it("shows Eri sad when the checks fail", async () => {
    signInAs("alice");
    renderGateRouter({
      stepChecks: checks({
        promptApi: async () => {
          throw new Error("boom");
        },
      }),
    });

    expect(
      await screen.findByRole("heading", { name: "Dakoro couldn't get ready" }),
    ).toBeInTheDocument();
    expect(document.querySelector(".error-state__eri img")?.getAttribute("src")).toContain(
      "eri-sad",
    );
  });

  it("takes a returning account from sign-in straight to the dashboard", async () => {
    let finishRead: ((value: UserRecord | null) => void) | undefined;
    const readAccount = vi.fn(
      () =>
        new Promise<UserRecord | null>((resolve) => {
          finishRead = resolve;
        }),
    );
    const { paths } = renderGateRouter({ initialPath: "/app/sign-in", readAccount });

    await screen.findByRole("heading", { name: "Sign in screen" });
    paths.length = 0;

    signInAs("alice");
    await waitFor(() => expect(readAccount).toHaveBeenCalledWith("alice"));
    // The stale signed-out answers may not send this account to Buddy setup.
    expect(paths).toEqual([]);

    act(() => finishRead?.(account({ withBuddy: true })));

    await screen.findByRole("heading", { name: "Dashboard screen" });
    expect(paths).toEqual(["/app/dashboard"]);
  });

  it("keeps a returning account's dashboard URL while auth and the read resolve", async () => {
    auth.current = { ...auth.current, state: "loading", user: null };
    let checksSettled: (() => void) | undefined;
    const checksDone = new Promise<void>((resolve) => {
      checksSettled = resolve;
    });
    let finishRead: ((value: UserRecord | null) => void) | undefined;
    const readAccount = vi.fn(
      () =>
        new Promise<UserRecord | null>((resolve) => {
          finishRead = resolve;
        }),
    );

    const { paths } = renderGateRouter({
      initialPath: "/app/dashboard",
      readAccount,
      stepChecks: checks({
        missingSteps: async () => {
          checksSettled?.();
          return [];
        },
      }),
    });

    // The device checks finish for no account while auth is still loading.
    await act(async () => {
      await checksDone;
      await Promise.resolve();
    });
    signInAs("alice");
    await waitFor(() => expect(readAccount).toHaveBeenCalledWith("alice"));

    // Nothing may move the URL until the account's own read is done.
    expect(paths).toEqual(["/app/dashboard"]);
    expect(screen.getByText("Getting Dakoro ready…")).toBeInTheDocument();

    act(() => finishRead?.(account({ withBuddy: true })));

    await screen.findByRole("heading", { name: "Dashboard screen" });
    expect(paths).toEqual(["/app/dashboard"]);
  });
});
