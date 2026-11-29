import type { ReactNode } from "react";
import type { AppPage, ModelStatus, ShellUser } from "./nav";
import { PhoneDock } from "./PhoneDock";
import { Sidebar } from "./Sidebar";
import { useSidebarState } from "./useSidebarState";

/** The two sidebar treatments on offer (design slice, round 2). */
export type ShellVariant = "a" | "b";

export interface AppShellProps {
  variant: ShellVariant;
  page: AppPage;
  user: ShellUser;
  model: ModelStatus;
  offline?: boolean;
  /** Force the first state (previews); defaults to what this device remembers. */
  initialCollapsed?: boolean;
  onNavigate?: (page: AppPage) => void;
  onStart?: () => void;
  onSignIn?: () => void;
  onSignOut?: () => void;
  children: ReactNode;
}

/**
 * The signed-in app frame: a collapsible sidebar on desktop, a floating
 * dock with a menu drawer on phones, and no top bar (the owner ruled out a
 * full-width bar with a bottom border for our rounded language).
 * - `a`: the sidebar is a floating printed panel; content sits on paper.
 * - `b`: the sidebar is a flush band of toned paper; content is a rounded
 *   paper sheet set into it.
 */
export function AppShell({
  variant,
  offline = false,
  initialCollapsed,
  children,
  ...nav
}: AppShellProps) {
  const { collapsed, toggle } = useSidebarState(initialCollapsed);
  return (
    <div className="shell" data-collapsed={collapsed || undefined} data-variant={variant}>
      <a className="shell__skip" href="#main">
        Skip to content
      </a>
      <aside aria-label="App" className="shell__side">
        <Sidebar {...nav} collapsed={collapsed} offline={offline} onToggle={toggle} />
      </aside>
      <main className="shell__main" id="main" tabIndex={-1}>
        {children}
      </main>
      <PhoneDock {...nav} offline={offline} />
    </div>
  );
}
