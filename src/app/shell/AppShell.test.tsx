import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "./AppShell";

const auth = vi.hoisted(() => ({
  current: {} as {
    state: string;
    user: { displayName: string | null; email: string | null } | null;
    signOutAccount: ReturnType<typeof vi.fn>;
  },
}));

vi.mock("../auth/AuthProvider", () => ({ useAuth: () => auth.current }));

beforeEach(() => {
  auth.current = {
    state: "guest",
    user: { displayName: null, email: null },
    signOutAccount: vi.fn(() => Promise.resolve()),
  };
});

afterEach(cleanup);

describe("AppShell", () => {
  it("renders the full-screen variant without app chrome", () => {
    render(
      <AppShell variant="fullscreen">
        <p>Onboarding content</p>
      </AppShell>,
    );

    expect(screen.getByText("Onboarding content")).toBeInTheDocument();
    expect(screen.queryByRole("banner")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /account menu/i })).not.toBeInTheDocument();
  });

  it("renders the bar, the content container and both slots in the main variant", () => {
    render(
      <AppShell
        modelStatus={<span>Models ready</span>}
        offlineNotice={<span>You&apos;re offline</span>}
        variant="main"
      >
        <p>Dashboard content</p>
      </AppShell>,
    );

    expect(screen.getByRole("link", { name: "Dakoro home" })).toHaveAttribute("href", "/app");
    expect(screen.getByText("Models ready")).toBeInTheDocument();
    expect(screen.getByText("You're offline")).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveTextContent("Dashboard content");
  });

  it("gives a guest no sign-out and no account menu", () => {
    render(
      <AppShell variant="main">
        <p>Dashboard content</p>
      </AppShell>,
    );

    expect(screen.getByText("Guest")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /account menu/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Sign out" })).not.toBeInTheDocument();
  });

  it("offers Sign out to a Google user and calls it", async () => {
    const user = userEvent.setup();
    auth.current = {
      state: "google",
      user: { displayName: "Ada", email: "ada@example.com" },
      signOutAccount: vi.fn(() => Promise.resolve()),
    };

    render(
      <AppShell variant="main">
        <p>Dashboard content</p>
      </AppShell>,
    );

    await user.click(screen.getByRole("button", { name: "Account menu for Ada" }));
    await user.click(await screen.findByRole("menuitem", { name: "Sign out" }));

    expect(auth.current.signOutAccount).toHaveBeenCalledTimes(1);
  });
});
