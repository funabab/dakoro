import { Label, ListBox, Select } from "@heroui/react";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";

export type ThemeChoice = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

/** The saved choice. "system" (the default) follows `prefers-color-scheme`. */
export const THEME_STORAGE_KEY = "dakoro-theme";

// The landing nav's old toggle wrote this key. It has no control any more, so
// a leftover value must not pin a visitor to a theme.
const LEGACY_THEME_STORAGE_KEY = "heroui-theme";
const PREFERS_DARK = "(prefers-color-scheme: dark)";

const ThemeContext = createContext<ThemeSetting | null>(null);

interface ThemeSetting {
  readonly theme: ThemeChoice;
  readonly resolvedTheme: ResolvedTheme | undefined;
  readonly setTheme: (theme: ThemeChoice) => void;
}

function isThemeChoice(value: unknown): value is ThemeChoice {
  return value === "system" || value === "light" || value === "dark";
}

/**
 * Reads the saved choice on this device, or "system" when none is saved or
 * storage is blocked. The old toggle's key is ignored and removed.
 */
export function readStoredTheme(): ThemeChoice {
  if (typeof window === "undefined") return "system";
  try {
    window.localStorage.removeItem(LEGACY_THEME_STORAGE_KEY);
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (isThemeChoice(stored)) return stored;
    if (stored !== null) window.localStorage.removeItem(THEME_STORAGE_KEY);
  } catch {
    // Storage unavailable: follow the system.
  }
  return "system";
}

function subscribeToSystemTheme(onChange: () => void) {
  const media = window.matchMedia(PREFERS_DARK);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function getSystemTheme(): ResolvedTheme {
  return window.matchMedia(PREFERS_DARK).matches ? "dark" : "light";
}

// Unknown during prerendering; the head script has already painted the frame.
function getServerSystemTheme(): undefined {
  return undefined;
}

function applyTheme(resolved: ResolvedTheme) {
  const root = document.documentElement;
  root.classList.remove(resolved === "dark" ? "light" : "dark");
  root.classList.add(resolved);
  root.setAttribute("data-theme", resolved);
}

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Applies the theme and follows the OS preference while the app is open.
 * `theme-init.js` paints the first frame before this provider mounts.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeChoice>(readStoredTheme);
  const systemTheme = useSyncExternalStore(
    subscribeToSystemTheme,
    getSystemTheme,
    getServerSystemTheme,
  );
  const resolvedTheme = theme === "system" ? systemTheme : theme;

  useIsomorphicLayoutEffect(() => {
    if (resolvedTheme) applyTheme(resolvedTheme);
  }, [resolvedTheme]);

  const setTheme = useCallback((next: ThemeChoice) => {
    setThemeState(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // The choice still applies to this tab.
    }
  }, []);

  const value = useMemo(
    () => ({ theme, resolvedTheme, setTheme }),
    [theme, resolvedTheme, setTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** The shared theme setting, or null outside the provider. */
export function useThemeSetting() {
  return useContext(ThemeContext);
}

const choices = [
  { id: "system", label: "System" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
] as const;

/**
 * System/Light/Dark picker for the development showcase. Product pages have
 * no toggle; the app's Settings screen will set this choice for real.
 */
export function ThemeToggle() {
  const setting = useThemeSetting();

  return (
    <Select
      className="min-w-32"
      isDisabled={!setting}
      value={setting?.theme ?? "system"}
      onChange={(value) => {
        if (isThemeChoice(value)) setting?.setTheme(value);
      }}
    >
      <Label>Theme</Label>
      <Select.Trigger>
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover>
        <ListBox items={choices}>
          {(choice) => (
            <ListBox.Item id={choice.id} textValue={choice.label}>
              {choice.label}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          )}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}
