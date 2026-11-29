import { useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useModelStatus } from "../model-status";
import type { ShellUser } from "./nav";
import { PhoneMenu } from "./PhoneMenu";
import { Sidebar } from "./Sidebar";
import { useOnline } from "./useOnline";
import { useSidebarState } from "./useSidebarState";

export interface AppShellProps {
  /**
   * `fullscreen` is for the splash and onboarding: no chrome, just the
   * screen. `main` is the signed-in app: the sidebar, the content sheet and
   * the phone drawer.
   */
  variant: "fullscreen" | "main";
  user?: ShellUser;
  onSignOut?: () => void;
  children: ReactNode;
}

/**
 * The app layout. Sign-in brings its own full-page layout, so it never uses
 * this component; onboarding keeps the plain fullscreen wrapper until its
 * approved frame is ported.
 */
export function AppShell({ variant, user, onSignOut, children }: AppShellProps) {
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
    <SignedInShell onSignOut={onSignOut} user={user ?? { kind: "guest" }}>
      {children}
    </SignedInShell>
  );
}

/**
 * The approved sidebar B: a collapsible rail on desktop and a menu button
 * with a drawer on phones. There is no top bar (the owner ruled out a
 * full-width bar with a bottom border for our rounded language).
 */
function SignedInShell({
  user,
  onSignOut,
  children,
}: {
  user: ShellUser;
  onSignOut?: () => void;
  children: ReactNode;
}) {
  const { collapsed, toggle } = useSidebarState();
  const model = useModelStatus();
  const online = useOnline();
  const navigate = useNavigate();
  const nav = {
    user,
    model,
    offline: !online,
    onSignOut,
    onSettings: () => void navigate({ to: "/app/settings", search: true }),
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
    </div>
  );
}
