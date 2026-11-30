import { useNavigate } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { env } from "~/config/runtime";
import { useOnline } from "../../shared/hooks/useOnline";
import { SetupModal } from "../session-setup/SetupModal";
import { DEFAULT_SETUP, type SetupDraft } from "../session-setup/setup";
import { useStartSession } from "../session-setup/useStartSession";
import { useModelStatus } from "./model-status";
import type { ShellUser } from "./nav";
import { PhoneMenu } from "./PhoneMenu";
import { Sidebar } from "./Sidebar";
import { useSidebarState } from "./useSidebarState";

export interface AppShellProps {
  /**
   * `fullscreen` is for the splash and onboarding: no chrome, just the
   * screen. `main` is the signed-in app: the sidebar, the content sheet and
   * the phone drawer.
   */
  variant: "fullscreen" | "main";
  user?: ShellUser;
  /** What a new session starts from: the account's session defaults (PRD 9.15). */
  defaults?: Omit<SetupDraft, "goal">;
  /** The goal of a session already running elsewhere (PRD 9.4). */
  running?: string;
  onSignOut?: () => void;
  children: ReactNode;
}

/**
 * The app layout. Sign-in brings its own full-page layout, so it never uses
 * this component; onboarding keeps the plain fullscreen wrapper until its
 * approved frame is ported.
 */
export function AppShell({ variant, user, defaults, running, onSignOut, children }: AppShellProps) {
  if (variant === "fullscreen") {
    return (
      <div className="app-shell app-shell--fullscreen">
        <main className="app-fullscreen" id="main" tabIndex={-1}>
          {children}
        </main>
      </div>
    );
  }

  return (
    <SignedInShell
      defaults={defaults ?? DEFAULT_SETUP}
      onSignOut={onSignOut}
      running={running}
      user={user ?? { kind: "guest" }}
    >
      {children}
    </SignedInShell>
  );
}

/**
 * The approved sidebar B: a collapsible rail on desktop and a menu button
 * with a drawer on phones. There is no top bar (the owner ruled out a
 * full-width bar with a bottom border for our rounded language).
 *
 * Start session opens the setup modal over whatever page the user is on
 * (owner, round 4); the dashboard's composer is the other way into setup,
 * and both hand over the same `SessionSetup`.
 */
function SignedInShell({
  user,
  defaults,
  running,
  onSignOut,
  children,
}: {
  user: ShellUser;
  defaults: Omit<SetupDraft, "goal">;
  running?: string;
  onSignOut?: () => void;
  children: ReactNode;
}) {
  const { collapsed, toggle } = useSidebarState();
  const model = useModelStatus();
  const online = useOnline();
  const navigate = useNavigate();
  const { start, busy, prepare } = useStartSession();
  const [setupOpen, setSetupOpen] = useState(false);
  const nav = {
    user,
    model,
    offline: !online,
    onSignOut,
    onStart: () => {
      // Opening setup is when the models load, or warm up again (PRD 9.10).
      prepare();
      setSetupOpen(true);
    },
    onSettings: () => void navigate({ to: "/app/settings" }),
  };

  return (
    <div className="shell" data-collapsed={collapsed || undefined}>
      <a className="shell__skip" href="#main">
        Skip to content
      </a>
      <aside aria-label="App" className="shell__side">
        <Sidebar {...nav} collapsed={collapsed} onToggle={toggle} />
      </aside>
      <main className="shell__main" id="main" tabIndex={-1}>
        {children}
      </main>
      <PhoneMenu {...nav} />
      <SetupModal
        busy={busy}
        defaults={defaults}
        isOpen={setupOpen}
        maxMinutes={env.VITE_MAX_SESSION_MINUTES}
        onOpenChange={setSetupOpen}
        running={running}
        onStart={(setup) => {
          setSetupOpen(false);
          start(setup);
        }}
      />
    </div>
  );
}
