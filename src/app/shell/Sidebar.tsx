import { Button, Kbd, Tooltip } from "@heroui/react";
import { PlayIcon, SidebarLeft01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link, useRouterState } from "@tanstack/react-router";
import { LayoutGroup, motion, useReducedMotion } from "motion/react";
import type { ReactElement, ReactNode } from "react";
import { Focusable } from "react-aria/Focusable";
import lockupDark from "../../assets/brand/logo-lockup-dark.svg";
import lockupLight from "../../assets/brand/logo-lockup-light.svg";
import type { ModelStatus } from "../model-status";
import { SoonTooltip } from "../SoonTooltip";
import { AccountArea } from "./AccountArea";
import { APP_NAV, type AppPage, appPageForPath, type ShellUser } from "./nav";
import { ModelIndicator, OfflineNotice } from "./StatusRows";

/** Apple keyboards show the Command key for the toggle shortcut; others show Ctrl. */
const APPLE = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

/** A tooltip that only appears on the collapsed rail, where labels are hidden. */
export function RailTip({
  label,
  show,
  children,
}: {
  label: ReactNode;
  show: boolean;
  children: ReactElement;
}) {
  return (
    <Tooltip closeDelay={0} delay={150} isDisabled={!show}>
      {children}
      <Tooltip.Content offset={14} placement="right">
        {label}
      </Tooltip.Content>
    </Tooltip>
  );
}

export interface SidebarProps {
  user: ShellUser;
  model: ModelStatus;
  offline: boolean;
  collapsed: boolean;
  /** Omit inside the phone drawer, which has its own close button. */
  onToggle?: () => void;
  /** Called after a destination is chosen (the drawer uses it to close). */
  onNavigate?: (page: AppPage) => void;
  onSignOut?: () => void;
  onSettings?: () => void;
}

/**
 * The app's navigation: the mark, Start session, the five destinations,
 * then status and the account. Expanded it shows labels; collapsed it is
 * an icon rail with tooltips. The same component fills the phone drawer.
 * Every destination is a real router link, so it works with the keyboard,
 * the middle mouse button and "open in a new tab". The links preload their
 * chunks on render, not on hover: a click straight after load (or a test's
 * synthetic click) has no intent delay, and the gate would otherwise show
 * its splash until a cold route chunk arrived.
 */
export function Sidebar({
  user,
  model,
  offline,
  collapsed,
  onToggle,
  onNavigate,
  onSignOut,
  onSettings,
}: SidebarProps) {
  const toggleLabel = collapsed ? "Expand sidebar" : "Collapse sidebar";
  const reduced = useReducedMotion();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const page = appPageForPath(pathname);
  return (
    <div className="side" data-collapsed={collapsed || undefined}>
      <div className="side__head">
        <Link
          aria-label="Dakoro, go to the dashboard"
          className="side__mark"
          onClick={() => onNavigate?.("dashboard")}
          preload="render"
          search
          to="/app/dashboard"
        >
          <img alt="" className="app-mark-light" height={36} src={lockupLight} width={141} />
          <img alt="" className="app-mark-dark" height={36} src={lockupDark} width={141} />
        </Link>
        {onToggle ? (
          <Tooltip closeDelay={0} delay={300}>
            <Button
              aria-expanded={!collapsed}
              aria-keyshortcuts="Meta+B Control+B"
              aria-label={toggleLabel}
              className="side__toggle"
              isIconOnly
              onPress={onToggle}
              size="sm"
              variant="ghost"
            >
              <HugeiconsIcon icon={SidebarLeft01Icon} size={20} strokeWidth={1.8} />
            </Button>
            <Tooltip.Content offset={10} placement={collapsed ? "right" : "bottom"}>
              <span className="side__tip">
                {toggleLabel}
                <Kbd>
                  <Kbd.Abbr keyValue={APPLE ? "command" : "ctrl"} />
                  <Kbd.Content>B</Kbd.Content>
                </Kbd>
              </span>
            </Tooltip.Content>
          </Tooltip>
        ) : null}
      </div>

      {/* Session setup is not built yet: the action stays visible, with the
          reason, instead of starting something imaginary. */}
      <SoonTooltip className="side__start-wrap" label="Start session" placement="right">
        <Button
          aria-label={collapsed ? "Start session" : undefined}
          className="side__start"
          fullWidth
          isDisabled
          size="md"
          variant="primary"
        >
          <HugeiconsIcon icon={PlayIcon} size={18} strokeWidth={2.2} />
          <span className="side__label">Start session</span>
        </Button>
      </SoonTooltip>

      <nav aria-label="Main" className="side__nav">
        <LayoutGroup id={onToggle ? "side" : "drawer"}>
          <ul>
            {APP_NAV.map((item) => {
              const current = item.id === page;
              return (
                <li key={item.id}>
                  <RailTip label={item.label} show={collapsed}>
                    <Focusable>
                      <Link
                        aria-current={current ? "page" : undefined}
                        aria-label={collapsed ? item.label : undefined}
                        className="side__item"
                        onClick={() => onNavigate?.(item.id)}
                        preload="render"
                        search
                        to={item.to}
                      >
                        {current ? (
                          <motion.span
                            className="side__pill"
                            layoutId="side-pill"
                            transition={
                              reduced
                                ? { duration: 0 }
                                : { type: "spring", stiffness: 520, damping: 40 }
                            }
                          />
                        ) : null}
                        <HugeiconsIcon icon={item.icon} size={20} strokeWidth={1.8} />
                        <span className="side__label">{item.label}</span>
                      </Link>
                    </Focusable>
                  </RailTip>
                </li>
              );
            })}
          </ul>
        </LayoutGroup>
      </nav>

      <div className="side__foot">
        {offline ? <OfflineNotice collapsed={collapsed} /> : null}
        <ModelIndicator collapsed={collapsed} status={model} />
        <AccountArea
          collapsed={collapsed}
          onSettings={onSettings}
          onSignOut={onSignOut}
          user={user}
        />
      </div>
    </div>
  );
}
