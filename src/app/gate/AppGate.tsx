import { Button } from "@heroui/react";
import { Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { type AuthContextValue, useAuth } from "../auth/AuthProvider";
import { getOnboardingChecks } from "../onboarding/checks";
import {
  type AppStep,
  appStepPath,
  appStepTarget,
  type OnboardingChecks,
  type OnboardingStepId,
  type PromptApiStatus,
  resolveAppStep,
} from "../onboarding/steps";
import { AppShell } from "../shell/AppShell";
import { Splash } from "../shell/Splash";

type ChecksState =
  | { status: "loading" }
  | { status: "ready"; promptApi: PromptApiStatus; missing: OnboardingStepId[] }
  | { status: "error" };

export interface AppGateValue {
  auth: AuthContextValue;
  checks: ChecksState;
  /** The resolved screen, or null while the splash or an error is showing. */
  step: AppStep | null;
  promptApi: PromptApiStatus | null;
  /** Marks a step done for this session; the device checks own the real state. */
  completeStep(step: OnboardingStepId): void;
  retryChecks(): void;
}

const AppGateContext = createContext<AppGateValue | null>(null);

/**
 * Resolves auth and the device checks once, then keeps the single source of
 * truth for which screen /app shows. Steps completed in this session are
 * layered over the checks so a step screen can hand over without a reload;
 * the real device checks remain authoritative after the next load.
 */
export function AppGateProvider({
  checks: injectedChecks,
  children,
}: {
  checks?: OnboardingChecks;
  children: ReactNode;
}) {
  const auth = useAuth();
  const [checks] = useState(() => injectedChecks ?? getOnboardingChecks());
  const [state, setState] = useState<ChecksState>({ status: "loading" });
  const [completed, setCompleted] = useState<ReadonlySet<OnboardingStepId>>(() => new Set());
  const [attempt, setAttempt] = useState(0);

  // `attempt` holds no value in the body: it exists to re-run this effect on retry.
  // biome-ignore lint/correctness/useExhaustiveDependencies: retry trigger
  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading" });
    Promise.all([checks.promptApi(), checks.missingSteps()])
      .then(([promptApi, missing]) => {
        if (!cancelled) setState({ status: "ready", promptApi, missing });
      })
      .catch((error: unknown) => {
        console.error("Dakoro couldn't run the device checks.", error);
        if (!cancelled) setState({ status: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [checks, attempt]);

  const completeStep = useCallback((step: OnboardingStepId) => {
    setCompleted((previous) => new Set(previous).add(step));
  }, []);

  const retryChecks = useCallback(() => {
    setAttempt((count) => count + 1);
  }, []);

  const missing =
    state.status === "ready" ? state.missing.filter((step) => !completed.has(step)) : [];
  const step =
    state.status === "ready"
      ? resolveAppStep({ auth: auth.state, promptApi: state.promptApi, missing })
      : null;

  return (
    <AppGateContext.Provider
      value={{
        auth,
        checks: state,
        step,
        promptApi: state.status === "ready" ? state.promptApi : null,
        completeStep,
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
  const navigate = useNavigate();
  const target = gate.step ? appStepTarget(gate.step) : null;
  const expected = gate.step ? appStepPath(gate.step) : null;

  useEffect(() => {
    if (!target || !expected || pathname === expected) return;
    if (target.to === "/app/onboarding/$step") {
      void navigate({ ...target, replace: true });
    } else {
      void navigate({ to: target.to, replace: true });
    }
  }, [target, expected, pathname, navigate]);

  if (gate.checks.status === "error") {
    return (
      <AppShell variant="fullscreen">
        <ChecksError onRetry={gate.retryChecks} />
      </AppShell>
    );
  }

  if (!gate.step || !expected || pathname !== expected) {
    return (
      <AppShell variant="fullscreen">
        <Splash />
      </AppShell>
    );
  }

  const variant = gate.step.kind === "dashboard" ? "main" : "fullscreen";
  return (
    <AppShell variant={variant}>
      <Outlet />
    </AppShell>
  );
}

function ChecksError({ onRetry }: { onRetry: () => void }) {
  return (
    <section
      aria-labelledby="checks-error-title"
      className="app-screen app-screen--narrow"
      role="alert"
    >
      <h1 className="font-display text-h2 font-bold" id="checks-error-title">
        Dakoro couldn&apos;t check this device
      </h1>
      <p className="text-body-l text-muted">
        Something stopped the device checks from finishing. Try again; if it keeps happening, reload
        the page.
      </p>
      <div className="app-actions">
        <Button onPress={onRetry} variant="primary">
          Try again
        </Button>
      </div>
    </section>
  );
}
