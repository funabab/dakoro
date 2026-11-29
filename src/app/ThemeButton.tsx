import { Button } from "@heroui/react";
import { Moon02Icon, Sun03Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useThemeState } from "../design-system/theme";

/**
 * The compact light/dark switch for the app's own screens (sign-in today).
 * The full System/Light/Dark select belongs in settings; this only flips
 * between the two, as the approved sign-in design does.
 */
export function ThemeButton() {
  const state = useThemeState();
  const dark = state?.resolvedTheme === "dark";
  return (
    <Button
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      isDisabled={!state}
      isIconOnly
      onPress={() => state?.setTheme(dark ? "light" : "dark")}
      size="md"
      variant="ghost"
    >
      <HugeiconsIcon icon={dark ? Sun03Icon : Moon02Icon} size={20} strokeWidth={1.8} />
    </Button>
  );
}
