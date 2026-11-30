import { useEffect } from "react";
import { setMotionPreference } from "../../design-system/motion";
import { THEME_STORAGE_KEY, useThemeSetting } from "../../design-system/theme";
import type { Settings } from "./settings";

/**
 * Applies the account's Appearance settings to the page (PRD 9.15). The
 * account is the source of truth, so the choice follows the user to another
 * device; this device keeps a copy of the last one only so the next load can
 * paint the right theme before the account has been read (`theme-init.js`).
 *
 * `null` means no account's settings are known yet (auth or the record is
 * still loading, or nobody is signed in): the page keeps what it has.
 */
export function useAppliedAppearance(
  settings: Pick<Settings, "theme" | "reduceMotion"> | null,
): void {
  const theme = useThemeSetting();
  const choice = settings?.theme;
  const motion = settings?.reduceMotion;
  const setTheme = theme?.setTheme;
  const current = theme?.theme;

  useEffect(() => {
    if (choice && setTheme && current !== choice) setTheme(choice);
  }, [choice, current, setTheme]);

  useEffect(() => {
    if (motion) setMotionPreference(motion);
  }, [motion]);
}

/**
 * Signing out, or deleting the account, puts this device back to following
 * the system: the next person here must not inherit the last account's theme.
 */
export function forgetAppearance(): void {
  setMotionPreference("system");
  try {
    window.localStorage.removeItem(THEME_STORAGE_KEY);
  } catch {
    // Nothing was remembered.
  }
}
