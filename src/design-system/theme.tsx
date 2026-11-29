import { Label, ListBox, Select, useTheme } from "@heroui/react";
import { createContext, type ReactNode, useContext, useLayoutEffect, useState } from "react";

const choices = [
  { id: "system", label: "System" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
] as const;

const ThemeContext = createContext<ReturnType<typeof useTheme> | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [storageAvailable] = useState(() => {
    try {
      window.localStorage.getItem("heroui-theme");
      return true;
    } catch {
      return false;
    }
  });

  if (!storageAvailable) {
    return children;
  }

  return <HeroUITheme>{children}</HeroUITheme>;
}

function HeroUITheme({ children }: { children: ReactNode }) {
  const state = useTheme("system");
  const { resolvedTheme } = state;

  useLayoutEffect(() => {
    // The OS may have changed between the head script and the hook's first render.
    if (resolvedTheme) {
      document.documentElement.classList.remove(resolvedTheme === "dark" ? "light" : "dark");
    }
  }, [resolvedTheme]);

  return <ThemeContext.Provider value={state}>{children}</ThemeContext.Provider>;
}

/**
 * The shared theme state, or `null` before hydration or when storage is
 * blocked. For compact controls (the landing nav's light/dark switch) that
 * can't use the full System/Light/Dark select.
 */
export function useThemeState() {
  return useContext(ThemeContext);
}

export function ThemeToggle() {
  const state = useContext(ThemeContext);

  return (
    <Select
      className="min-w-32"
      isDisabled={!state}
      value={state?.theme ?? "system"}
      onChange={(value) => {
        if (value === "system" || value === "light" || value === "dark") {
          state?.setTheme(value);
        }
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
