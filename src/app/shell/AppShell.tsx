import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import lockupDark from "../../assets/brand/logo-lockup-dark.svg";
import lockupLight from "../../assets/brand/logo-lockup-light.svg";
import { UserMenu } from "./UserMenu";

export interface AppShellProps {
  /**
   * `fullscreen` is for sign-in and onboarding: no chrome, just the screen.
   * `main` is the signed-in app: top bar, optional model status and offline
   * notice slots, and the content container.
   */
  variant: "fullscreen" | "main";
  /** Reserves the top-bar slot for the model status indicator (PRD 9.10). */
  modelStatus?: ReactNode;
  /** Reserves the place above the content for the offline notice (PRD 9.18). */
  offlineNotice?: ReactNode;
  children: ReactNode;
}

/**
 * The app layout shell. This is structure only: the sign-in and onboarding
 * visuals are still being designed and will replace their screen contents.
 */
export function AppShell({ variant, modelStatus, offlineNotice, children }: AppShellProps) {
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
    <div className="app-shell">
      <a
        className="focus:rounded-control-md sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:bg-[var(--accent)] focus:px-4 focus:py-2 focus:font-bold focus:text-[var(--accent-foreground)]"
        href="#main"
      >
        Skip to content
      </a>
      <header className="app-bar">
        <div className="app-bar__inner">
          {/* Straight to the dashboard: a link to /app would push a history
              entry the gate then replaces, leaving Back with nothing to do.
              `search` keeps the current query, so the brand click is the same
              URL on the dashboard and adds no history entry. */}
          <Link aria-label="Dakoro home" className="app-brand" search to="/app/dashboard">
            <img alt="" className="app-brand__light" height={30} src={lockupLight} width={117} />
            <img alt="" className="app-brand__dark" height={30} src={lockupDark} width={117} />
          </Link>
          <div className="app-bar__tools">
            {modelStatus ? <div className="app-model-status">{modelStatus}</div> : null}
            <UserMenu />
          </div>
        </div>
      </header>
      {offlineNotice ? (
        <div className="app-offline" role="status">
          <div className="app-offline__inner">{offlineNotice}</div>
        </div>
      ) : null}
      <main className="app-main" id="main" tabIndex={-1}>
        <div className="app-container">{children}</div>
      </main>
    </div>
  );
}
