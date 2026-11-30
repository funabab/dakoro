import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterContextProvider,
} from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetTestModelLoader, setTestModelStatus, testModelLoader } from "#test/model-status";
import { AppShell } from "./AppShell";
import { SIDEBAR_VISIBLE_QUERY } from "./useSidebarState";

vi.mock("../model-status", async () => (await import("#test/model-status")).modelStatusModule);

/** A memory router with the shell's real destinations, for its links. */
function renderInRouter(node: ReactNode) {
  const root = createRootRoute({ component: () => <Outlet /> });
  const app = createRoute({ getParentRoute: () => root, path: "/app" });
  const pages = ["dashboard", "routines", "activity", "achievements", "settings"].map((path) =>
    createRoute({ getParentRoute: () => app, path, component: () => null }),
  );
  const router = createRouter({
    routeTree: root.addChildren([app.addChildren(pages)]),
    history: createMemoryHistory({ initialEntries: ["/app/dashboard"] }),
    scrollRestoration: false,
  });
  const preloadRoute = vi.spyOn(router, "preloadRoute");
  return {
    router,
    preloadRoute,
    ...render(<RouterContextProvider router={router}>{node}</RouterContextProvider>),
  };
}

const guest = { kind: "guest" } as const;
const googleUser = { kind: "google", name: "Ada Lovelace", email: "ada@example.com" } as const;

beforeEach(() => {
  resetTestModelLoader();
  window.localStorage.clear();
  // These tests run at desktop width, where the rail and its shortcut show.
  vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
    matches: query === SIDEBAR_VISIBLE_QUERY,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  }));
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe("AppShell", () => {
  it("renders the full-screen variant without app chrome", () => {
    renderInRouter(
      <AppShell variant="fullscreen">
        <p>Onboarding content</p>
      </AppShell>,
    );

    expect(screen.getByText("Onboarding content")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Main" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Collapse sidebar" })).not.toBeInTheDocument();
  });

  it("renders the sidebar and the content sheet in the main variant", () => {
    renderInRouter(
      <AppShell user={guest} variant="main">
        <p>Dashboard content</p>
      </AppShell>,
    );

    expect(screen.getByRole("navigation", { name: "Main" })).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveTextContent("Dashboard content");
    expect(screen.getByRole("button", { name: "Collapse sidebar" })).toBeInTheDocument();
    expect(screen.getByText("Buddy is ready")).toBeInTheDocument();
  });

  it("makes every destination a real link with its href", () => {
    renderInRouter(
      <AppShell user={guest} variant="main">
        <p>Dashboard content</p>
      </AppShell>,
    );

    const dashboard = screen.getByRole("link", { name: "Dashboard" });
    expect(dashboard.tagName).toBe("A");
    expect(dashboard).toHaveAttribute("href", "/app/dashboard");
    for (const [name, href] of [
      ["Routines", "/app/routines"],
      ["Activity", "/app/activity"],
      ["Achievements", "/app/achievements"],
      ["Settings", "/app/settings"],
    ] as const) {
      expect(screen.getByRole("link", { name })).toHaveAttribute("href", href);
    }
    expect(dashboard).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Routines" })).not.toHaveAttribute("aria-current");
  });

  it("preloads every destination as the sidebar renders, not on hover", () => {
    const { preloadRoute } = renderInRouter(
      <AppShell user={guest} variant="main">
        <p>Dashboard content</p>
      </AppShell>,
    );

    const targets = preloadRoute.mock.calls.map(
      ([options]) => (options as { to?: string } | undefined)?.to,
    );
    for (const to of [
      "/app/dashboard",
      "/app/routines",
      "/app/activity",
      "/app/achievements",
      "/app/settings",
    ]) {
      expect(targets).toContain(to);
    }
  });

  it("gives a guest the sign-in nudge, no sign-out and an enabled sign-in", () => {
    renderInRouter(
      <AppShell user={guest} variant="main">
        <p>Dashboard content</p>
      </AppShell>,
    );

    expect(screen.getByText("Sign in to keep your records")).toBeInTheDocument();
    const signIn = screen.getByRole("button", { name: "Sign in with Google" });
    expect(signIn).toBeEnabled();
    expect(screen.queryByText(/sign out/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /account/i })).not.toBeInTheDocument();
  });

  it("offers Settings and Sign out to a Google user, and signs out", async () => {
    const user = userEvent.setup();
    const onSignOut = vi.fn();
    renderInRouter(
      <AppShell onSignOut={onSignOut} user={googleUser} variant="main">
        <p>Dashboard content</p>
      </AppShell>,
    );

    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText("ada@example.com")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Account: Ada Lovelace" }));
    expect(await screen.findByRole("menuitem", { name: "Settings" })).toBeInTheDocument();
    await user.click(await screen.findByRole("menuitem", { name: "Sign out" }));

    expect(onSignOut).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(screen.queryByRole("menuitem", { name: "Sign out" })).not.toBeInTheDocument(),
    );
  });

  it("collapses to the rail, remembers it, and toggles with Cmd/Ctrl+B", async () => {
    const first = renderInRouter(
      <AppShell user={guest} variant="main">
        <p>Dashboard content</p>
      </AppShell>,
    );
    const shell = () => first.container.querySelector(".shell");
    expect(shell()).not.toHaveAttribute("data-collapsed");

    fireEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    expect(shell()).toHaveAttribute("data-collapsed");
    expect(window.localStorage.getItem("dakoro-sidebar")).toBe("collapsed");
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeInTheDocument();

    act(() => {
      fireEvent.keyDown(window, { key: "b", ctrlKey: true });
    });
    expect(shell()).not.toHaveAttribute("data-collapsed");
    expect(window.localStorage.getItem("dakoro-sidebar")).toBe("expanded");

    act(() => {
      fireEvent.keyDown(window, { key: "b", metaKey: true });
    });
    expect(shell()).toHaveAttribute("data-collapsed");

    // A reload in the same browser (a fresh mount) keeps the choice.
    first.unmount();
    const second = renderInRouter(
      <AppShell user={guest} variant="main">
        <p>Dashboard content</p>
      </AppShell>,
    );
    expect(second.container.querySelector(".shell")).toHaveAttribute("data-collapsed");
  });

  it("shows the offline notice from the browser's events", () => {
    renderInRouter(
      <AppShell user={guest} variant="main">
        <p>Dashboard content</p>
      </AppShell>,
    );

    expect(screen.queryByText("You're offline")).not.toBeInTheDocument();
    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    expect(screen.getByText("You're offline")).toBeInTheDocument();
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    expect(screen.queryByText("You're offline")).not.toBeInTheDocument();
  });

  it("opens the phone drawer with the whole sidebar", async () => {
    const user = userEvent.setup();
    renderInRouter(
      <AppShell user={guest} variant="main">
        <p>Dashboard content</p>
      </AppShell>,
    );

    await user.click(screen.getByRole("button", { name: "Menu" }));
    const drawer = await screen.findByRole("dialog", { name: "Menu" });
    const routines = within(drawer).getByRole("link", { name: "Routines" });
    expect(routines).toHaveAttribute("href", "/app/routines");
    expect(within(drawer).getByText("Sign in to keep your records")).toBeInTheDocument();
    await user.click(routines);
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Menu" })).not.toBeInTheDocument(),
    );
  });

  it("says whether Buddy's models are resting, loading or ready (PRD 9.10)", () => {
    renderInRouter(
      <AppShell user={guest} variant="main">
        <p>Dashboard content</p>
      </AppShell>,
    );
    expect(screen.getByText("Buddy is ready")).toBeInTheDocument();

    act(() => setTestModelStatus("loading"));
    expect(screen.getByText("Getting Buddy ready…")).toBeInTheDocument();

    // Not loaded is a state of its own, never an error.
    act(() => setTestModelStatus("idle"));
    expect(screen.getByText("Buddy is resting")).toBeInTheDocument();
    expect(screen.getByText("Loads when you start a session")).toBeInTheDocument();
  });

  it("loads the models when session setup opens, from the account's defaults", async () => {
    const user = userEvent.setup();
    renderInRouter(
      <AppShell
        defaults={{ where: "device", minutes: 45, mode: "focused" }}
        user={guest}
        variant="main"
      >
        <p>Dashboard content</p>
      </AppShell>,
    );
    expect(testModelLoader.ensure).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Start session" }));
    const dialog = await screen.findByRole("dialog", { name: "Start a session" });
    // Chrome may have unloaded Gemini Nano: opening setup warms it again.
    expect(testModelLoader.ensure).toHaveBeenCalledTimes(1);
    expect(within(dialog).getByRole("textbox", { name: "Minutes" })).toHaveValue("45");
  });

  it("opens session setup from Start session", async () => {
    const user = userEvent.setup();
    renderInRouter(
      <AppShell user={guest} variant="main">
        <p>Dashboard content</p>
      </AppShell>,
    );

    await user.click(screen.getByRole("button", { name: "Start session" }));
    const dialog = await screen.findByRole("dialog", { name: "Start a session" });
    expect(
      within(dialog).getByRole("heading", { name: "What are we getting done?" }),
    ).toBeInTheDocument();
  });
});
