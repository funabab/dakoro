import type { ReactNode } from "react";
import type { AppPage, ModelStatus, ShellUser } from "./nav";
import { PhoneMenu } from "./PhoneMenu";
import { Sidebar } from "./Sidebar";
import { useSidebarState } from "./useSidebarState";

export interface AppShellProps {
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
 * The signed-in app frame: a collapsible sidebar on desktop, a menu button
 * with a drawer on phones, and no top bar (the owner ruled out a
 * full-width bar with a bottom border for our rounded language). The
 * sidebar is a flush band of toned paper and the content is a rounded
 * paper sheet set into it.
 */
export function AppShell({ offline = false, initialCollapsed, children, ...nav }: AppShellProps) {
  const { collapsed, toggle } = useSidebarState(initialCollapsed);
  return (
    <div className="shell" data-collapsed={collapsed || undefined}>
      <a className="shell__skip" href="#main">
        Skip to content
      </a>
      <aside aria-label="App" className="shell__side">
        <Sidebar {...nav} collapsed={collapsed} offline={offline} onToggle={toggle} />
      </aside>
      <main className="shell__main" id="main" tabIndex={-1}>
        {children}
      </main>
      <PhoneMenu {...nav} offline={offline} />
    </div>
  );
}
