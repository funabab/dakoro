import { Avatar, Button, Dropdown, Tooltip } from "@heroui/react";
import {
  Login01Icon,
  Logout01Icon,
  Settings01Icon,
  UnfoldMoreIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { InfoTip } from "./InfoTip";
import type { ShellUser } from "./nav";
import { TIPS } from "./tips";

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

/**
 * The account, at the sidebar's foot (PRD 9.2). A signed-in user gets a
 * menu with Sign out. A guest gets no sign-out anywhere, because it would
 * cut them off from their records; they get a standing, gentle nudge to
 * sign in instead.
 */
export function AccountArea({
  user,
  collapsed,
  onSignIn,
  onSignOut,
  onSettings,
}: {
  user: ShellUser;
  collapsed: boolean;
  onSignIn?: () => void;
  onSignOut?: () => void;
  onSettings?: () => void;
}) {
  if (user.kind === "guest") {
    if (collapsed) {
      return (
        <Tooltip closeDelay={0} delay={150}>
          <Button
            aria-label="Sign in to keep your records"
            className="side__guest-rail"
            isIconOnly
            onPress={onSignIn}
            variant="secondary"
          >
            <HugeiconsIcon icon={Login01Icon} size={20} strokeWidth={1.8} />
            <span aria-hidden="true" className="side__nudge-dot" />
          </Button>
          <Tooltip.Content offset={14} placement="right">
            <strong>You're a guest</strong>
            <br />
            Sign in to keep your records.
          </Tooltip.Content>
        </Tooltip>
      );
    }
    return (
      <section aria-label="Account" className="side__guest">
        <p className="side__guest-title">
          Sign in to keep your records
          <InfoTip about="guest records">{TIPS.guest}</InfoTip>
        </p>
        <p className="side__guest-text">As a guest, they live in this browser only.</p>
        <Button fullWidth onPress={onSignIn} size="sm" variant="secondary">
          <HugeiconsIcon icon={Login01Icon} size={16} strokeWidth={2} />
          Sign in with Google
        </Button>
      </section>
    );
  }
  return (
    <Dropdown>
      <Button
        aria-label={`Account: ${user.name}`}
        className="side__account"
        fullWidth
        variant="ghost"
      >
        <Avatar size="sm">
          <Avatar.Fallback>{initials(user.name)}</Avatar.Fallback>
        </Avatar>
        <span className="side__account-text">
          <strong>{user.name}</strong>
          <small>{user.email}</small>
        </span>
        <HugeiconsIcon className="side__account-more" icon={UnfoldMoreIcon} size={16} />
      </Button>
      <Dropdown.Popover placement={collapsed ? "right bottom" : "top start"}>
        <Dropdown.Menu
          aria-label="Account"
          onAction={(key) => (key === "sign-out" ? onSignOut?.() : onSettings?.())}
        >
          <Dropdown.Item id="settings" textValue="Settings">
            <HugeiconsIcon icon={Settings01Icon} size={18} strokeWidth={1.8} />
            Settings
          </Dropdown.Item>
          <Dropdown.Item id="sign-out" textValue="Sign out">
            <HugeiconsIcon icon={Logout01Icon} size={18} strokeWidth={1.8} />
            Sign out
          </Dropdown.Item>
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}
