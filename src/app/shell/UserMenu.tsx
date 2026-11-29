import { Avatar, Dropdown } from "@heroui/react";
import UserIcon from "@hugeicons/core-free-icons/UserIcon";
import { HugeiconsIcon } from "@hugeicons/react";
import { type ReactNode, useState } from "react";
import { useAuth } from "../auth/AuthProvider";

/** A neutral person glyph: a guest has no name, and "D" reads as a monogram. */
function PersonIcon() {
  return <HugeiconsIcon aria-hidden="true" icon={UserIcon} size={18} strokeWidth={1.8} />;
}

/**
 * The account control in the app bar (PRD 9.2). A Google user gets a menu with
 * Sign out; a guest gets the same avatar with no menu at all, because guests
 * have no sign-out anywhere.
 */
export function UserMenu() {
  const { state, user, signOutAccount } = useAuth();
  const [signingOut, setSigningOut] = useState(false);

  if (state !== "google" && state !== "guest") return null;

  const initial = (user?.displayName ?? user?.email ?? "").trim().charAt(0).toUpperCase();
  const renderAvatar = (fallback: ReactNode) => (
    <Avatar aria-hidden="true" color="accent" size="sm">
      <Avatar.Fallback>{fallback}</Avatar.Fallback>
    </Avatar>
  );

  if (state === "guest") {
    return (
      <div className="app-user">
        {renderAvatar(<PersonIcon />)}
        <span className="app-user__label">Guest</span>
      </div>
    );
  }

  return (
    <Dropdown>
      <Dropdown.Trigger
        aria-label={user?.displayName ? `Account menu for ${user.displayName}` : "Account menu"}
        className="app-user"
      >
        {renderAvatar(initial || <PersonIcon />)}
      </Dropdown.Trigger>
      <Dropdown.Popover placement="bottom end">
        <Dropdown.Menu
          onAction={(key) => {
            if (key !== "sign-out" || signingOut) return;
            setSigningOut(true);
            void signOutAccount()
              .catch((error: unknown) => {
                console.error("Dakoro couldn't sign out.", error);
              })
              .finally(() => setSigningOut(false));
          }}
        >
          <Dropdown.Item id="sign-out" textValue="Sign out">
            Sign out
          </Dropdown.Item>
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}
