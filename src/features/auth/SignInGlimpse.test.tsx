import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BuddyGlimpse } from "./BuddyGlimpse";
import { SignInScreen } from "./SignInScreen";

vi.mock("./actions", () => ({
  signInWithGoogle: vi.fn(),
  continueAsGuest: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function mediaQuery(matches: boolean): MediaQueryList {
  return {
    matches,
    media: "(prefers-reduced-motion: reduce)",
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  };
}

describe("SignInGlimpse", () => {
  it("hides the decorative stage from assistive tech", () => {
    const { container } = render(<SignInScreen />);
    const stage = container.querySelector(".sig__stage");
    const desk = container.querySelector(".sig__desk");
    expect(stage).toHaveAttribute("aria-hidden", "true");
    expect(desk).toHaveAttribute("aria-hidden", "true");
    expect(desk).toHaveAttribute("inert");
    // The real controls stay in the accessible tree.
    expect(screen.getByRole("main")).toBeInTheDocument();
  });

  it("keeps Eri in one calm pose when the buttons are hovered or focused", async () => {
    const user = userEvent.setup();
    const { container } = render(<SignInScreen />);
    const pose = () => container.querySelector(".sig__eri img")?.getAttribute("src");
    const before = pose();
    expect(before).toContain("eri-wave");

    await user.hover(screen.getByRole("button", { name: "Continue with Google" }));
    expect(pose()).toBe(before);

    await user.hover(screen.getByRole("button", { name: "Continue as guest" }));
    expect(pose()).toBe(before);

    // The mark is a link home and the first tab stop; the button is next.
    await user.tab();
    expect(screen.getByRole("link", { name: "Dakoro home" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "Continue with Google" })).toHaveFocus();
    expect(pose()).toBe(before);
  });
});

describe("BuddyGlimpse", () => {
  it("counts down while motion is allowed, and stops on unmount", () => {
    vi.useFakeTimers();
    const { container, unmount } = render(<BuddyGlimpse goal="Pay the bill" />);
    const clock = () => container.querySelector(".glimpse__clock")?.textContent;
    expect(clock()).toBe("24:12");

    act(() => vi.advanceTimersByTime(1000));
    expect(clock()).toBe("24:11");

    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not start its timer under reduced motion", () => {
    vi.useFakeTimers();
    vi.spyOn(window, "matchMedia").mockReturnValue(mediaQuery(true));
    const { container } = render(<BuddyGlimpse goal="Pay the bill" />);
    const clock = () => container.querySelector(".glimpse__clock")?.textContent;
    expect(clock()).toBe("24:12");

    act(() => vi.advanceTimersByTime(3000));
    expect(clock()).toBe("24:12");
    expect(vi.getTimerCount()).toBe(0);
  });
});
