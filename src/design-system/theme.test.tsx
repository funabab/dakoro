import { runInNewContext } from "node:vm";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ThemeProvider, ThemeToggle } from "./theme";
import themeInitScript from "./theme-init.js?raw";

const key = "heroui-theme";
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
    ["obsolete-theme", true, "dark"],
    ["obsolete-theme", false, "light"],
    ["", true, "dark"],
  ] as const)("resolves %s with system dark=%s to %s", (stored, systemDark, expected) => {
    mockSystemTheme(systemDark);
    document.documentElement.classList.add("keep", expected === "dark" ? "light" : "dark");
    if (stored !== null) localStorage.setItem(key, stored);

    runHeadScript();

    expectTheme(expected);
    expect(document.documentElement).toHaveClass("keep");
    const valid = stored === "light" || stored === "dark" || stored === "system";
    expect(localStorage.getItem(key)).toBe(valid ? stored : null);
  });

  it("follows the system when storage is blocked", () => {
    mockSystemTheme(true);
    const storage = {
      getItem: () => {
        throw new DOMException("Storage is blocked", "SecurityError");
      },
    };

    runInNewContext(themeInitScript, { document, localStorage: storage, window });

    expectTheme("dark");
  });
});

describe("ThemeToggle", () => {
  it("persists Light, Dark and System and follows system changes", async () => {
    const setSystem = mockSystemTheme(false);
    const user = userEvent.setup();
    runHeadScript();

    render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>,
    );
    const trigger = screen.getByRole("button", { name: /theme/i });
    expect(trigger).toHaveTextContent("System");
    expectTheme("light");

    for (const [choice, resolved] of [
      ["Dark", "dark"],
      ["Light", "light"],
      ["System", "light"],
    ] as const) {
      await user.click(trigger);
      await user.click(await screen.findByRole("option", { name: choice }));
      expect(trigger).toHaveTextContent(choice);
      expect(localStorage.getItem(key)).toBe(choice.toLowerCase());
      expectTheme(resolved);
    }

    setSystem(true);
    await waitFor(() => expectTheme("dark"));
    expect(trigger).toHaveTextContent("System");
  });

  it("shows the stored selection on mount", () => {
    mockSystemTheme(true);
    localStorage.setItem(key, "light");
    runHeadScript();

    render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>,
    );

    expect(screen.getByRole("button", { name: /theme/i })).toHaveTextContent("Light");
    expectTheme("light");
  });
});
