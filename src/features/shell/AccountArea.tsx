import { Avatar, Button, Dropdown } from "@heroui/react";
import {
  Login01Icon,
  Logout01Icon,
  Settings01Icon,
  UnfoldMoreIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { InfoTip } from "../../shared/InfoTip";
import { useGuestSignIn } from "../auth/GuestSignIn";
import type { ShellUser } from "./nav";

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function GuestSignInButton({
  collapsed,
  pending,
  onPress,
}: {
  collapsed: boolean;
  pending: boolean;
  onPress: () => void;
}) {
  return (
    <Button
      aria-label={collapsed ? "Sign in with Google" : undefined}
      className={collapsed ? "side__guest-rail" : undefined}
      fullWidth={!collapsed}
      isPending={pending}
      onPress={onPress}
      size="sm"
      variant="secondary"
    >
      <HugeiconsIcon icon={Login01Icon} size={collapsed ? 20 : 16} strokeWidth={1.8} />
      {collapsed ? null : "Sign in with Google"}
    </Button>
  );
}

/**
 * The account, at the sidebar's foot (PRD 9.2). A signed-in user gets a
 * menu with Settings and Sign out. A guest gets no sign-out anywhere,
 * because it would cut them off from their records; they get a standing,
 * gentle nudge to sign in instead, which upgrades the guest in place.
 */
export function AccountArea({
  user,
  collapsed,
  onSignOut,
  onSettings,
}: {
  user: ShellUser;
  collapsed: boolean;
  onSignOut?: () => void;
  onSettings?: () => void;
}) {
  const guestSignIn = useGuestSignIn();

  if (user.kind === "guest") {
    if (collapsed) {
      return (
        <div className="side__guest-rail-wrap">
          <GuestSignInButton collapsed onPress={guestSignIn.start} pending={guestSignIn.pending} />
          <span aria-hidden="true" className="side__nudge-dot" />
          {guestSignIn.dialog}
        </div>
      );
    }
    return (
      <section aria-label="Account" className="side__guest">
        <p className="side__guest-title">
          <span className="info-line">
            <span>Sign in to keep your records</span>
            <InfoTip
              content={{
                text: "As a guest, your sessions and streaks live only in this browser. Signing in with Google keeps them safe and on every device.",
              }}
              label="Sign in to keep your records"
            />
          </span>
        </p>
        <p className="side__guest-text">As a guest, they live in this browser only.</p>
        <GuestSignInButton
          collapsed={false}
          onPress={guestSignIn.start}
          pending={guestSignIn.pending}
        />
        {guestSignIn.dialog}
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
          {user.email ? <small>{user.email}</small> : null}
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
