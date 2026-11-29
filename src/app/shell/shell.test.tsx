import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Sidebar } from "./Sidebar";
import { useSidebarState } from "./useSidebarState";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("useSidebarState", () => {
  it("starts expanded, and remembers a collapse on this device", () => {
    const first = renderHook(() => useSidebarState());
    expect(first.result.current.collapsed).toBe(false);
    act(() => first.result.current.toggle());
    expect(first.result.current.collapsed).toBe(true);
    expect(window.localStorage.getItem("dakoro-sidebar")).toBe("collapsed");
    first.unmount();
    expect(renderHook(() => useSidebarState()).result.current.collapsed).toBe(true);
  });

  it("toggles with Cmd/Ctrl+B, and leaves a plain B alone", () => {
    const { result } = renderHook(() => useSidebarState());
    act(() => {
      fireEvent.keyDown(window, { key: "b" });
    });
    expect(result.current.collapsed).toBe(false);
    act(() => {
      fireEvent.keyDown(window, { key: "b", ctrlKey: true });
    });
    expect(result.current.collapsed).toBe(true);
    act(() => {
      fireEvent.keyDown(window, { key: "B", metaKey: true });
    });
    expect(result.current.collapsed).toBe(false);
  });
});

describe("Sidebar", () => {
  const base = { page: "dashboard", model: "ready", offline: false } as const;

  it("marks the current page and names every destination on the rail", () => {
    render(<Sidebar {...base} collapsed onToggle={() => {}} user={{ kind: "guest" }} />);
    expect(screen.getByRole("link", { name: "Dashboard" }).getAttribute("aria-current")).toBe(
      "page",
    );
    for (const name of ["Routines", "Activity", "Achievements", "Settings"]) {
      expect(screen.getByRole("link", { name })).toBeTruthy();
    }
    expect(screen.getByRole("button", { name: "Start session" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeTruthy();
  });

  it("gives a guest a sign-in nudge and no sign-out", () => {
    render(<Sidebar {...base} collapsed={false} user={{ kind: "guest" }} />);
    expect(screen.getByText("Sign in to keep your records")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign in with Google" })).toBeTruthy();
    expect(screen.queryByText(/sign out/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /account/i })).toBeNull();
  });

  it("pauses Start session and says why when offline", () => {
    render(<Sidebar {...base} collapsed={false} offline user={{ kind: "guest" }} />);
    expect(screen.getByRole("button", { name: "Start session" }).hasAttribute("disabled")).toBe(
      true,
    );
    expect(screen.getByText("You're offline")).toBeTruthy();
  });
});
