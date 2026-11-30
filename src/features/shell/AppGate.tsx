import { Button } from "@heroui/react";
import { Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { acknowledgeCloudNotice, isCloudNoticeAcknowledged } from "~/lib/device/cloud-notice";
import {
  chooseCloudReaderHere,
  forgetReaderChoiceHere,
  isCloudReaderChosen,
  setAccountReaderChoice,
} from "~/lib/device/reader-choice";
import { setReaderRoute } from "~/lib/models/route";
import type { ZoneChange } from "~/lib/progress/dates";
import { zoneAt } from "~/lib/progress/dates";
import { appClock } from "../../lib/clock";
import { useOnline } from "../../shared/hooks/useOnline";
import { type AuthContextValue, useAuth } from "../auth/AuthProvider";
import type { BuddyProfile } from "../auth/buddy-profile";
import { reloadApp } from "../auth/reload";
import {
  changeTimeZone as changeStoredTimeZone,
  detectTimeZone,
  readUserRecord,
  saveBuddyProfile,
  saveSettings as saveStoredSettings,
  type TimeZoneChange,
  type UserRecord,
  watchUserRecord,
} from "../auth/user-record";
import { createGuestReminderState, type GuestReminderState } from "../dashboard/GuestReminder";
import { ErrorState } from "../errors/ErrorState";
import { getOnboardingChecks } from "../onboarding/checks";
import {
  type AppStep,
  appPathTarget,
  appStepPath,
  BUDDY_SETUP_STEP,
  missingOnboardingSteps,
  type OnboardingChecks,
  type OnboardingDeviceActions,
  type OnboardingStepId,
  type PromptApiStatus,
  resolveAppStep,
} from "../onboarding/steps";
import { useActiveSession } from "../session/useActiveSession";
import { forgetAppearance, useAppliedAppearance } from "../settings/appearance";
import {
  DEFAULT_SETTINGS,
  type Settings,
  settingsFromRecord,
  withSettings,
} from "../settings/settings";
import { AppShell } from "./AppShell";
import { useAppOpen } from "./app-open";
import { useModelLoading } from "./model-status";
import { APP_NAV, type ShellUser } from "./nav";
import { Splash } from "./Splash";
import { setSetupReturn, setupReturn } from "./setup-return";

/** The signed-in destinations the shell may show; all share one gate step. */
const APP_PAGE_PATHS: ReadonlySet<string> = new Set([
  ...APP_NAV.map((item) => item.to),
  // The session screen is not a sidebar destination, but a started session
  // opens it while the gate's step is still the signed-in app.
  "/app/session",
]);

type ChecksState =
  | { status: "loading" }
  | {
      status: "ready";
      /**
       * The account these answers belong to. Auth can resolve after the checks
       * for `null` finish, so a ready state is only usable for the same uid;
       * otherwise a returning account would be sent to Buddy setup first.
       */
      uid: string | null;
      promptApi: PromptApiStatus;
      missing: OnboardingStepId[];
      /** The account's Buddy profile, for the dashboard greeting. */
      buddy: BuddyProfile | null;
      /**
       * The IANA zone recorded at sign-in (PRD 9.2). Routine schedules and
       * calendars count in it, so screens read it here instead of probing the
       * device again.
       */
      timeZone: string | null;
      /** Zones the recorded one replaced, oldest first (PRD 9.15). */
      zoneHistory: ZoneChange[];
      /** Server time of the last time zone change, if there was one. */
      timeZoneChangedAt: number | null;
      /** The account's settings (PRD 9.15); the defaults until some are saved. */
      settings: Settings;
    }
  | { status: "error" };

export interface AppGateValue {
  auth: AuthContextValue;
  checks: ChecksState;
  /** The resolved screen, or null while the splash or an error is showing. */
  step: AppStep | null;
  promptApi: PromptApiStatus | null;
  /** The account's Buddy profile once the record is read, else null. */
  buddy: BuddyProfile | null;
  /**
   * The zone the account records time in: the stored one once the record is
   * read, the device's until then (PRD 9.2, TECH-STACK 8.1).
   */
  timeZone: string;
  /**
   * The recorded zone as stored, with its history and the time of the last
   * change, for Settings (PRD 9.15). `timeZone` above is the zone in force
   * right now, which is the old one until the day after a change.
   */
  zone: { zone: string; history: readonly ZoneChange[]; changedAt: number | null };
  /** The account's settings; every screen reads them here (PRD 9.15). */
  settings: Settings;
  /**
   * Saves a change to the account's settings. The new value shows at once
   * and is put back if the write fails; the promise rejects then, so the
   * caller can say so.
   */
  saveSettings(change: Partial<Settings>): Promise<void>;
  /** Changes the recorded time zone, from the next day (PRD 9.15). */
  changeTimeZone(zone: string): Promise<void>;
  /** The setup steps still to do, in order, for the step tracker. */
  missing: readonly OnboardingStepId[];
  /** A check is running again after Check again; the current screen stays up. */
  checking: boolean;
  /** The device actions the onboarding screens run. */
  device: OnboardingDeviceActions;
  /** Marks a step done for this session; the device checks own the real state. */
  completeStep(step: OnboardingStepId): void;
  /**
   * Takes back a step that was skipped in this page, so the gate shows it
   * again once the setting that kept it away is turned on (Settings sends
   * the person back to a skipped step, PRD 9.15).
   */
  reopenStep(step: OnboardingStepId): void;
  /** Writes Buddy's profile to `users/{uid}` and completes the step. */
  saveBuddy(profile: BuddyProfile): Promise<void>;
  /**
   * Records that this account has read the cloud reader's notice in this
   * browser, and completes the step (PRD 9.1, a device without Gemini Nano).
   */
  acknowledgeCloudNotice(): void;
  /**
   * A Skip on the Gemini Nano download (PRD 9.1): the account uses the
   * cloud reader from now on, in every browser. The caller has shown the
   * cloud reader's notice and the person accepted it, so the notice step is
   * not shown again in this browser.
   */
  skipNano(): void;
  /**
   * Whether the cloud reader is this account's choice, not the only route
   * a browser has. Settings then offers to set Gemini Nano up, where the
   * browser can run it.
   */
  cloudReaderChosen: boolean;
  /**
   * Undoes the Skip on the account, then reloads so nothing keeps using the
   * reader it started with: the gate shows the Gemini Nano download, or
   * just uses Gemini Nano if it is already here. Rejects, without
   * reloading, when the change can't be saved.
   */
  setUpNano(): Promise<void>;
  /** Reads the device checks again without the splash (a model was downloaded). */
  recheck(): void;
  /** Whether this app open has reminded a guest to sign in (PRD 9.2). */
  guestReminder: GuestReminderState;
  retryChecks(): void;
}

const AppGateContext = createContext<AppGateValue | null>(null);

const NO_STEPS: ReadonlySet<OnboardingStepId> = new Set();

/** Whether two small plain records hold the same values, whatever the key order. */
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  if (keys.length !== Object.keys(right).length) return false;
  return keys.every((key) => key in right && sameValue(left[key], right[key]));
}

/** The session-completed steps belong to one account; another uid starts clean. */
interface CompletedSteps {
  uid: string | null;
  steps: ReadonlySet<OnboardingStepId>;
}

export interface AppGateProviderProps {
  checks?: OnboardingChecks;
  /** Reads `users/{uid}`; tests inject a fake. */
  readAccount?: (uid: string) => Promise<UserRecord | null>;
  /**
   * Watches `users/{uid}` for changes made elsewhere. The real listener by
   * default; with an injected `readAccount` there is no document to watch,
   * so nothing is watched unless this is injected too.
   */
  watchAccount?: (uid: string, onRecord: (record: UserRecord) => void) => () => void;
  /** Writes Buddy's profile to `users/{uid}`; tests inject a fake. */
  writeAccount?: (uid: string, profile: BuddyProfile) => Promise<void>;
  /** Writes the settings to `users/{uid}`; tests inject a fake. */
  writeSettings?: (uid: string, settings: Settings) => Promise<void>;
  /** Changes the recorded zone on `users/{uid}`; tests inject a fake. */
  writeTimeZone?: (uid: string, zone: string, now: number) => Promise<TimeZoneChange>;
  children: ReactNode;
}

/**
 * Resolves auth, the device checks and the account record, then keeps the
 * single source of truth for which screen /app shows. Everything account-
 * scoped is keyed on the uid: the checks run again and session-completed
 * steps are dropped when another account signs in on the same tab. Device
 * checks stay authoritative after the next load; Buddy setup comes from
 * `users/{uid}` and never from the device.
 */
export function AppGateProvider({
  checks: injectedChecks,
  readAccount,
  watchAccount,
  writeAccount,
  writeSettings,
  writeTimeZone,
  children,
}: AppGateProviderProps) {
  const auth = useAuth();
  const [checks] = useState(() => injectedChecks ?? getOnboardingChecks());
  const [loadAccount] = useState(() => readAccount ?? readUserRecord);
  const [watch] = useState(() => watchAccount ?? (readAccount ? null : watchUserRecord));
  const [storeAccount] = useState(() => writeAccount ?? saveBuddyProfile);
  // One per app open: a reload is a new open and reminds again.
  const [guestReminder] = useState(createGuestReminderState);
  const [storeSettings] = useState(() => writeSettings ?? saveStoredSettings);
  const [storeTimeZone] = useState(() => writeTimeZone ?? changeStoredTimeZone);
  const [state, setState] = useState<ChecksState>({ status: "loading" });
  const [completed, setCompleted] = useState<CompletedSteps>({ uid: null, steps: NO_STEPS });
  const [attempt, setAttempt] = useState(0);
  const [checking, setChecking] = useState(false);
  const uid = auth.user?.uid ?? null;

  // A Skip on Gemini Nano made in this page belongs to the account that made it.
  const choiceUid = useRef(uid);
  if (choiceUid.current !== uid) {
    choiceUid.current = uid;
    forgetReaderChoiceHere();
  }

  // `attempt` holds no value in the body: it exists to re-run this effect on retry.
  // biome-ignore lint/correctness/useExhaustiveDependencies: retry trigger
  useEffect(() => {
    let cancelled = false;
    // A retry keeps the resolved screen up (with its Check again button pending)
    // instead of flashing the splash, so the user never loses their place.
    setState((previous) => (previous.status === "ready" ? previous : { status: "loading" }));
    // The account comes first: whether it skipped Gemini Nano decides which
    // reader the device checks answer for (PRD 9.1).
    (uid ? loadAccount(uid) : Promise.resolve(null))
      .then((account) => {
        setAccountReaderChoice(account?.settings?.screenReader === "cloud");
        return Promise.all([checks.promptApi(), checks.missingSteps(), account] as const);
      })
      .then(([promptApi, deviceMissing, account]) => {
        if (cancelled) return;
        // Which reader this browser uses is decided here, before any screen
        // that could use a model opens (PRD 8.2, TECH-STACK 7.4).
        setReaderRoute(promptApi.kind === "cloud" ? "cloud" : "device");
        setChecking(false);
        setState({
          status: "ready",
          uid,
          promptApi,
          missing: missingOnboardingSteps({
            deviceMissing,
            buddyConfigured: account?.buddy !== undefined,
          }),
          buddy: account?.buddy ?? null,
          timeZone: account?.timeZone ?? null,
          zoneHistory: account?.zoneHistory ?? [],
          timeZoneChangedAt: account?.timeZoneChangedAt ?? null,
          settings: account?.settings ?? settingsFromRecord(undefined),
        });
      })
      .catch((error: unknown) => {
        console.error("Dakoro couldn't get the app ready.", error);
        if (cancelled) return;
        setChecking(false);
        setState({ status: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [checks, loadAccount, attempt, uid]);

  const sessionSteps = completed.uid === uid ? completed.steps : NO_STEPS;

  const completeStep = useCallback(
    (step: OnboardingStepId) => {
      setCompleted((previous) => {
        const steps = previous.uid === uid ? previous.steps : NO_STEPS;
        return { uid, steps: new Set(steps).add(step) };
      });
    },
    [uid],
  );

  const reopenStep = useCallback(
    (step: OnboardingStepId) => {
      setCompleted((previous) => {
        if (previous.uid !== uid || !previous.steps.has(step)) return previous;
        const steps = new Set(previous.steps);
        steps.delete(step);
        return { uid, steps };
      });
    },
    [uid],
  );

  const acknowledgeNotice = useCallback(() => {
    if (uid) acknowledgeCloudNotice(uid);
    completeStep("cloud-notice");
  }, [uid, completeStep]);

  const retryChecks = useCallback(() => {
    setChecking(true);
    setAttempt((count) => count + 1);
  }, []);

  // Saves of this tab that have not been answered yet. While there are any,
  // the record's other versions are not applied (see the watcher below).
  const buddySaves = useRef(0);
  const settingsSaves = useRef(0);

  const saveBuddy = useCallback(
    async (profile: BuddyProfile) => {
      if (!uid) throw new Error("Buddy setup needs a signed-in account.");
      buddySaves.current += 1;
      try {
        await storeAccount(uid, profile);
      } finally {
        buddySaves.current -= 1;
      }
      // The dashboard reads this state, not the record, so the greeting uses
      // the new name at once instead of waiting for the next load.
      setState((previous) =>
        previous.status === "ready" && previous.uid === uid
          ? { ...previous, buddy: profile }
          : previous,
      );
      completeStep(BUDDY_SETUP_STEP);
    },
    [uid, storeAccount, completeStep],
  );

  // Settings save as they change (PRD 9.15). Each save is queued behind the
  // one before it, so two quick changes can't land out of order, and each
  // writes the whole map as it stands after its own change.
  const saving = useRef<Promise<void>>(Promise.resolve());
  const latest = useRef<Settings>(DEFAULT_SETTINGS);
  if (state.status === "ready" && state.uid === uid) latest.current = state.settings;

  const saveSettings = useCallback(
    (change: Partial<Settings>) => {
      if (!uid) return Promise.reject(new Error("Settings need a signed-in account."));
      const before = latest.current;
      const next = withSettings(before, change);
      latest.current = next;
      const apply = (settings: Settings) =>
        setState((previous) =>
          previous.status === "ready" && previous.uid === uid
            ? { ...previous, settings }
            : previous,
        );
      apply(next);
      settingsSaves.current += 1;
      const write = saving.current
        .catch(() => undefined)
        .then(() => storeSettings(uid, latest.current))
        .finally(() => {
          settingsSaves.current -= 1;
        });
      saving.current = write;
      return write.catch((error: unknown) => {
        // Put back only what this change touched: a later change that is
        // still being saved keeps its own values.
        const reverted = { ...latest.current };
        for (const key of Object.keys(change) as (keyof Settings)[]) {
          Object.assign(reverted, { [key]: before[key] });
        }
        latest.current = reverted;
        apply(reverted);
        throw error;
      });
    },
    [uid, storeSettings],
  );

  const skipNano = useCallback(() => {
    chooseCloudReaderHere();
    if (uid) acknowledgeCloudNotice(uid);
    void saveSettings({ screenReader: "cloud" })
      .catch((error: unknown) => {
        // The Skip still holds for this page; the next open offers the
        // download again.
        console.error("Dakoro couldn't save the choice to skip Gemini Nano.", error);
      })
      // The checks now answer for the cloud reader: its steps replace Nano's.
      .then(() => setAttempt((count) => count + 1));
  }, [uid, saveSettings]);

  const setUpNano = useCallback(async () => {
    await saveSettings({ screenReader: "auto" });
    reloadApp();
  }, [saveSettings]);

  const changeTimeZone = useCallback(
    async (zone: string) => {
      if (!uid) throw new Error("The time zone needs a signed-in account.");
      await appClock.sync();
      const changed = await storeTimeZone(uid, zone, appClock.now());
      setState((previous) =>
        previous.status === "ready" && previous.uid === uid
          ? {
              ...previous,
              timeZone: changed.timeZone,
              zoneHistory: changed.zoneHistory,
              timeZoneChangedAt: appClock.now(),
            }
          : previous,
      );
    },
    [uid, storeTimeZone],
  );

  const recheck = useCallback(() => setAttempt((count) => count + 1), []);

  // Another tab or device changed the account (a new avatar or name, a
  // setting): this tab takes it without a reload (review). Only Buddy's
  // profile and the settings follow; they are whole values written in one
  // go, so the newest confirmed version is always right. Something this tab
  // is still saving wins until its save is answered. A session in progress
  // keeps the settings it started with (PRD 9.4): it took its own copy.
  const loadedUid = state.status === "ready" ? state.uid : null;
  useEffect(() => {
    if (!watch || !uid || loadedUid !== uid) return;
    return watch(uid, (record) => {
      const takeBuddy = buddySaves.current === 0 && record.buddy !== undefined;
      const takeSettings = settingsSaves.current === 0;
      setState((previous) => {
        if (previous.status !== "ready" || previous.uid !== uid) return previous;
        let next = previous;
        // Buddy setup is this tab's own step: a profile only replaces one.
        if (takeBuddy && previous.buddy !== null && !sameValue(previous.buddy, record.buddy)) {
          next = { ...next, buddy: record.buddy ?? null };
        }
        if (takeSettings && !sameValue(previous.settings, record.settings)) {
          next = { ...next, settings: record.settings };
        }
        return next;
      });
    });
  }, [watch, uid, loadedUid]);

  // A ready state from another uid is loading: the effect below re-runs for the
  // new account, and its answers (Buddy setup in particular) are the only ones
  // that may move the URL.
  const ready = state.status === "ready" && state.uid === uid ? state : null;
  const settings = ready ? ready.settings : DEFAULT_SETTINGS;
  // A Skip on the speech step is the account's choice (PRD 9.1 step 4): the
  // step stays away on every device until voice input is turned on again.
  // A Skip on Buddy's voice is the same: it turns "Buddy speaks aloud" off,
  // and the step stays away until that is turned on again in Settings.
  const missing = ready
    ? ready.missing.filter(
        (step) =>
          !sessionSteps.has(step) &&
          !(step === "speech" && settings.voiceInput === "off") &&
          !(step === "voice-download" && !settings.speaksAloud) &&
          // The notice is acknowledged once per account in this browser.
          !(step === "cloud-notice" && isCloudNoticeAcknowledged(uid)),
      )
    : [];
  const storedZone = ready?.timeZone ?? detectTimeZone();
  const zoneHistory = ready?.zoneHistory ?? [];
  const step = ready
    ? resolveAppStep({ auth: auth.state, promptApi: ready.promptApi, missing })
    : null;

  return (
    <AppGateContext.Provider
      value={{
        auth,
        checks: state,
        step,
        promptApi: ready ? ready.promptApi : null,
        buddy: ready ? ready.buddy : null,
        // A change applies from the next day: until then the old zone is the
        // one in force (PRD 9.15).
        timeZone: zoneAt({ zone: storedZone, history: zoneHistory }, appClock.now()),
        zone: {
          zone: storedZone,
          history: zoneHistory,
          changedAt: ready?.timeZoneChangedAt ?? null,
        },
        settings,
        saveSettings,
        changeTimeZone,
        recheck,
        guestReminder,
        missing,
        checking,
        device: checks,
        completeStep,
        reopenStep,
        saveBuddy,
        acknowledgeCloudNotice: acknowledgeNotice,
        skipNano,
        cloudReaderChosen: isCloudReaderChosen(),
        setUpNano,
        retryChecks,
      }}
    >
      {children}
    </AppGateContext.Provider>
  );
}

export function useAppGate(): AppGateValue {
  const value = useContext(AppGateContext);
  if (!value) throw new Error("useAppGate() must be used inside <AppGateProvider>.");
  return value;
}

/**
 * Renders the shell and the matched child, or sends the URL to the screen the
 * gate resolved. Every automatic redirect replaces the history entry, so the
 * Back button can never bounce between two gate decisions (brief, routes).
 */
export function AppGate() {
  const gate = useAppGate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  // Set only once the matched route has loaded (its lazy chunk is in and the
  // match is resolved), so it, not `pathname`, decides when the screen exists.
  const resolvedPathname = useRouterState({
    select: (state) => state.resolvedLocation?.pathname,
  });
  // The splat route is a real 404 for a signed-in account: it must not be
  // bounced to the dashboard, or the page could never be reached.
  const catchAll = useRouterState({
    select: (state) => state.matches.at(-1)?.routeId === "/app/$",
  });
  const navigate = useNavigate();
  const expected = gate.step ? appStepPath(gate.step) : null;
  // The signed-in app shares one gate step: every shell destination is a
  // valid URL once nothing is missing, so the gate must not bounce the
  // sidebar's links back to the dashboard. The 404 is valid in the same way.
  const onStepPath =
    expected !== null &&
    (pathname === expected ||
      (gate.step?.kind === "dashboard" && (APP_PAGE_PATHS.has(pathname) || catchAll)));
  const redirected = useRef(false);
  const online = useOnline();
  const inApp = gate.step?.kind === "dashboard";

  // The account's theme and Reduce motion apply to every screen (PRD 9.15).
  useAppliedAppearance(gate.checks.status === "ready" && gate.auth.user ? gate.settings : null);

  // PRD 9.3: each time the app opens, and again when the connection returns,
  // record the missed occurrences and then check for awards. Not during a
  // session: no award is ever written or shown while one is active (9.14).
  // PRD 9.10: the models load only once the account is known and onboarding
  // is done, so the account's own loading setting applies from the start.
  useModelLoading(inApp ? gate.settings : null);

  useAppOpen({
    uid: gate.auth.user?.uid ?? null,
    timeZone: gate.timeZone,
    online,
    enabled: inApp && pathname !== "/app/session",
  });

  // Back in the app with no step showing: a return to Settings that was
  // never used (the step was left, not finished) must not fire later.
  const onOnboarding = pathname.startsWith("/app/onboarding/");
  useEffect(() => {
    if (inApp && onStepPath && !onOnboarding) setSetupReturn(null);
  }, [inApp, onStepPath, onOnboarding]);

  useEffect(() => {
    if (!expected || onStepPath) return;
    // A link from inside the app to a public page (the credits, the landing
    // page) changes the address before this layout unmounts: that is the
    // user leaving, not a wrong screen to correct.
    if (!pathname.startsWith("/app")) return;
    const target = appPathTarget(expected);
    redirected.current = true;
    // A step that Settings sent the person to leads back to Settings, to
    // the section they left, once it is finished or skipped (PRD 9.15).
    const back = target.to === "/app/dashboard" && onOnboarding ? setupReturn() : null;
    if (back) {
      setSetupReturn(null);
      void navigate({ to: "/app/settings", search: { section: back }, replace: true });
      return;
    }
    if (target.to === "/app/onboarding/$step") {
      void navigate({ ...target, replace: true });
    } else {
      void navigate({ to: target.to, replace: true });
    }
  }, [expected, onStepPath, onOnboarding, pathname, navigate]);

  // A gate redirect lands on an already-mounted screen, so focus would fall to
  // <body> and nothing would announce it. Once the URL settles and the target
  // route's chunk has loaded, move focus to the new screen's heading (or its
  // main region) for keyboard and screen-reader users.
  useEffect(() => {
    if (!redirected.current || !expected || !onStepPath || resolvedPathname !== pathname) {
      return;
    }
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    // The resolved match and the child's commit are not the same tick, so give
    // the heading a few frames. This is a safety net, not the old wait: the
    // chunk decision above means the route is already loaded.
    const focusScreen = () => {
      const main = document.getElementById("main");
      const heading = main?.querySelector("h1");
      if (!heading && attempts < 5) {
        attempts += 1;
        timer = setTimeout(focusScreen, 16);
        return;
      }
      redirected.current = false;
      (heading ?? main)?.focus();
    };

    timer = setTimeout(focusScreen, 0);
    return () => {
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [expected, onStepPath, pathname, resolvedPathname]);

  if (gate.checks.status === "error") {
    return (
      <AppShell variant="fullscreen">
        <ChecksError onRetry={gate.retryChecks} />
      </AppShell>
    );
  }

  // While the target route's chunk loads, the old match may still be rendered
  // (or return null): keep the splash instead of showing an empty screen.
  if (!gate.step || !expected || !onStepPath || resolvedPathname !== pathname) {
    return (
      <AppShell variant="fullscreen">
        <Splash />
      </AppShell>
    );
  }

  // Sign-in, the onboarding steps and a running session bring their own
  // full-page frames (the approved designs), so none is wrapped in the shell.
  // PRD 9.4: the session is the only thing to do in this tab until it ends.
  if (
    gate.step.kind === "sign-in" ||
    gate.step.kind === "onboarding" ||
    pathname === "/app/session"
  ) {
    return <Outlet />;
  }

  const variant = gate.step.kind === "dashboard" ? "main" : "fullscreen";
  return (
    <SignedInApp gate={gate} variant={variant}>
      <Outlet />
    </SignedInApp>
  );
}

/**
 * The shell around a signed-in page. A component of its own so the watch on
 * the one-session slot only runs for an account that is inside the app.
 */
function SignedInApp({
  gate,
  variant,
  children,
}: {
  gate: AppGateValue;
  variant: "main" | "fullscreen";
  children: ReactNode;
}) {
  const running = useActiveSession(variant === "main" ? (gate.auth.user?.uid ?? null) : null);
  const signOut = () => {
    void gate.auth
      .signOutAccount()
      // The next person on this computer follows the system again.
      .then(forgetAppearance)
      .catch((error: unknown) => {
        console.error("Dakoro couldn't sign out.", error);
      });
  };
  return (
    <AppShell
      defaults={{
        where: "device",
        minutes: gate.settings.defaultMinutes,
        mode: gate.settings.defaultMode,
      }}
      onSignOut={signOut}
      running={running}
      user={shellUser(gate.auth)}
      variant={variant}
    >
      {children}
    </AppShell>
  );
}

/** The account as the shell shows it: a guest, or Google's name and email. */
function shellUser(auth: AuthContextValue): ShellUser {
  if (auth.state !== "google") return { kind: "guest" };
  const email = auth.user?.email ?? "";
  return {
    kind: "google",
    name: auth.user?.displayName?.trim() || email || "Friend",
    email,
  };
}

function ChecksError({ onRetry }: { onRetry: () => void }) {
  return (
    <section
      aria-labelledby="checks-error-title"
      className="error-page error-page--fullscreen"
      role="alert"
    >
      <ErrorState
        actions={
          <Button onPress={onRetry} size="lg" variant="primary">
            Try again
          </Button>
        }
        headingId="checks-error-title"
        pose="sad"
        title="Dakoro couldn't get ready"
      >
        Something stopped Dakoro from finishing its checks. Try&nbsp;again; if it keeps happening,
        reload the page.
      </ErrorState>
    </section>
  );
}
