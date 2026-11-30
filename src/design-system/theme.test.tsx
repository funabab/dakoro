import { runInNewContext } from "node:vm";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { THEME_STORAGE_KEY, ThemeProvider, useThemeSetting } from "./theme";
import themeInitScript from "./theme-init.js?raw";

const legacyKey = "heroui-theme";
const prefersDark = "(prefers-color-scheme: dark)";

function mockSystemTheme(initiallyDark: boolean) {
  const media = new EventTarget();
  let dark = initiallyDark;
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query === prefersDark && dark,
      addEventListener: media.addEventListener.bind(media),
      removeEventListener: media.removeEventListener.bind(media),
    })),
  );

  return (isDark: boolean) => {
    dark = isDark;
    media.dispatchEvent(new Event("change"));
  };
}

function runHeadScript() {
  runInNewContext(themeInitScript, { document, localStorage, window });
}

function expectTheme(theme: "light" | "dark") {
  expect(document.documentElement).toHaveAttribute("data-theme", theme);
  expect(document.documentElement).toHaveClass(theme);
  expect(document.documentElement).not.toHaveClass(theme === "dark" ? "light" : "dark");
  expect(document.documentElement).not.toHaveClass("system");
}

function ResolvedThemeProbe() {
  const setting = useThemeSetting();
  return <p>{setting?.resolvedTheme ?? "unknown"}</p>;
}

function ThemeProbe() {
  const setting = useThemeSetting();
  return (
    <div>
      <p data-testid="choice">{setting?.theme}</p>
      <p data-testid="resolved">{setting?.resolvedTheme ?? "unknown"}</p>
      {(["light", "dark", "system"] as const).map((choice) => (
        <button key={choice} onClick={() => setting?.setTheme(choice)} type="button">
          Set {choice}
        </button>
      ))}
    </div>
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  document.documentElement.removeAttribute("class");
  document.documentElement.removeAttribute("data-theme");
});

describe("theme in the document head", () => {
  it.each([
    ["light", true, "light"],
    ["dark", false, "dark"],
    ["system", true, "dark"],
    ["system", false, "light"],
    [null, true, "dark"],
    [null, false, "light"],
    ["obsolete-theme", true, "dark"],
    ["obsolete-theme", false, "light"],
    ["", true, "dark"],
  ] as const)("resolves %s with system dark=%s to %s", (stored, systemDark, expected) => {
    mockSystemTheme(systemDark);
    document.documentElement.classList.add("keep", expected === "dark" ? "light" : "dark");
    if (stored !== null) localStorage.setItem(THEME_STORAGE_KEY, stored);

    runHeadScript();

    expectTheme(expected);
    expect(document.documentElement).toHaveClass("keep");
    const valid = stored === "light" || stored === "dark" || stored === "system";
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe(valid ? stored : null);
  });

  it("clears the old toggle's choice and follows the system", () => {
    mockSystemTheme(false);
    localStorage.setItem(legacyKey, "dark");

    runHeadScript();

    expectTheme("light");
    expect(localStorage.getItem(legacyKey)).toBeNull();
  });

  it("clears the old choice even when a saved choice exists", () => {
    mockSystemTheme(false);
    localStorage.setItem(legacyKey, "dark");
    localStorage.setItem(THEME_STORAGE_KEY, "light");

    runHeadScript();

    expectTheme("light");
    expect(localStorage.getItem(legacyKey)).toBeNull();
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
  });

  it("follows the system when storage is blocked", () => {
    mockSystemTheme(true);
    const storage = {
      getItem: () => {
        throw new DOMException("Storage is blocked", "SecurityError");
      },
      removeItem: () => {
        throw new DOMException("Storage is blocked", "SecurityError");
      },
    };

    runInNewContext(themeInitScript, { document, localStorage: storage, window });

    expectTheme("dark");
  });
});

describe("ThemeProvider", () => {
  it("applies the system theme and follows live changes", async () => {
    const setSystem = mockSystemTheme(false);

    render(
      <ThemeProvider>
        <ResolvedThemeProbe />
      </ThemeProvider>,
    );
    expect(screen.getByText("light")).toBeInTheDocument();
    expectTheme("light");

    act(() => setSystem(true));
    await waitFor(() => expectTheme("dark"));
    expect(screen.getByText("dark")).toBeInTheDocument();
  });

  it("ignores and clears the old toggle's stored choice", () => {
    mockSystemTheme(false);
    localStorage.setItem(legacyKey, "dark");

    render(
      <ThemeProvider>
        <ResolvedThemeProbe />
      </ThemeProvider>,
    );

    expect(screen.getByText("light")).toBeInTheDocument();
    expectTheme("light");
    expect(localStorage.getItem(legacyKey)).toBeNull();
  });

  it("removes an unrecognised saved choice", () => {
    mockSystemTheme(true);
    localStorage.setItem(THEME_STORAGE_KEY, "brutalism");

    render(
      <ThemeProvider>
        <ResolvedThemeProbe />
      </ThemeProvider>,
    );

    expectTheme("dark");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });

  it("persists each choice and returns to the system", async () => {
    const setSystem = mockSystemTheme(false);
    const user = userEvent.setup();

    render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>,
    );
    expect(screen.getByTestId("choice")).toHaveTextContent("system");
    expect(screen.getByTestId("resolved")).toHaveTextContent("light");

    for (const [choice, resolved] of [
      ["dark", "dark"],
      ["light", "light"],
      ["system", "light"],
    ] as const) {
      await user.click(screen.getByRole("button", { name: `Set ${choice}` }));
      expect(screen.getByTestId("choice")).toHaveTextContent(choice);
      expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe(choice);
      expectTheme(resolved);
    }

    act(() => setSystem(true));
    await waitFor(() => expectTheme("dark"));
    expect(screen.getByTestId("resolved")).toHaveTextContent("dark");
  });
});

/** What Settings does with the theme: read the choice and set another. */
function Chooser() {
  const setting = useThemeSetting();
  return (
    <button onClick={() => setting?.setTheme("dark")} type="button">
      {setting?.theme}
    </button>
  );
}

describe("the theme setting", () => {
  it("shows the saved selection and changes it", async () => {
    const user = userEvent.setup();
    mockSystemTheme(false);

    render(
      <ThemeProvider>
        <Chooser />
      </ThemeProvider>,
    );
    const button = screen.getByRole("button");
    expect(button).toHaveTextContent("system");
    expectTheme("light");

    await user.click(button);
    expect(button).toHaveTextContent("dark");
    // Kept on this device so the next load paints it before the account is read.
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expectTheme("dark");
  });

  it("shows the saved selection on mount", () => {
    mockSystemTheme(true);
    localStorage.setItem(THEME_STORAGE_KEY, "light");

    render(
      <ThemeProvider>
        <Chooser />
      </ThemeProvider>,
    );

    expect(screen.getByRole("button")).toHaveTextContent("light");
    expectTheme("light");
  });
});
