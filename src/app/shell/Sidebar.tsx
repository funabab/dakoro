import { Button, Kbd, Link, Tooltip } from "@heroui/react";
import { PlayIcon, SidebarLeft01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { LayoutGroup, motion, useReducedMotion } from "motion/react";
import type { ReactElement, ReactNode } from "react";
import lockupDark from "../../assets/brand/logo-lockup-dark.svg";
import lockupLight from "../../assets/brand/logo-lockup-light.svg";
import { AccountArea } from "./AccountArea";
import { APP_NAV, type AppPage, type ModelStatus, type ShellUser } from "./nav";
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
  page: AppPage;
  user: ShellUser;
  model: ModelStatus;
  offline: boolean;
  collapsed: boolean;
  /** Omit inside the phone drawer, which has its own close button. */
  onToggle?: () => void;
  onNavigate?: (page: AppPage) => void;
  onStart?: () => void;
  onSignIn?: () => void;
  onSignOut?: () => void;
}

/**
 * The app's navigation: the mark, Start session, the five destinations,
 * then status and the account. Expanded it shows labels; collapsed it is
 * an icon rail with tooltips. The same component fills the phone drawer.
 */
export function Sidebar({
  page,
  user,
  model,
  offline,
  collapsed,
  onToggle,
  onNavigate,
  onStart,
  onSignIn,
  onSignOut,
}: SidebarProps) {
  const toggleLabel = collapsed ? "Expand sidebar" : "Collapse sidebar";
  const reduced = useReducedMotion();
  return (
    <div className="side" data-collapsed={collapsed || undefined}>
      <div className="side__head">
        <Link
          aria-label="Dakoro, go to the dashboard"
          className="side__mark"
          onPress={() => onNavigate?.("dashboard")}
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

      <RailTip
        label={offline ? "Start session (needs a connection)" : "Start session"}
        show={collapsed}
      >
        <Button
          aria-label={collapsed ? "Start session" : undefined}
          className="side__start"
          fullWidth
          isDisabled={offline}
          onPress={onStart}
          variant="primary"
        >
          <HugeiconsIcon icon={PlayIcon} size={18} strokeWidth={2.2} />
          <span className="side__label">Start session</span>
        </Button>
      </RailTip>

      <nav aria-label="Main" className="side__nav">
        <LayoutGroup id={onToggle ? "side" : "drawer"}>
          <ul>
            {APP_NAV.map((item) => {
              const current = item.id === page;
              return (
                <li key={item.id}>
                  <RailTip label={item.label} show={collapsed}>
                    <Link
                      aria-current={current ? "page" : undefined}
                      aria-label={collapsed ? item.label : undefined}
                      className="side__item"
                      onPress={() => onNavigate?.(item.id)}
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
          onSignIn={onSignIn}
          onSignOut={onSignOut}
          onSettings={() => onNavigate?.("settings")}
          user={user}
        />
      </div>
    </div>
  );
}
