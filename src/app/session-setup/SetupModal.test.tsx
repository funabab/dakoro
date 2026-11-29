import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SetupModal } from "./SetupModal";
import { DEFAULT_SETUP } from "./setup";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function open(overrides: Partial<Parameters<typeof SetupModal>[0]> = {}) {
  const onStart = vi.fn();
  render(
    <SetupModal
      defaults={DEFAULT_SETUP}
      example="Clear my inbox"
      isOpen
      maxMinutes={180}
      onOpenChange={() => undefined}
      onStart={onStart}
      {...overrides}
    />,
  );
  return onStart;
}

describe("Session setup modal (B)", () => {
  it("asks the approved question and shows every row", () => {
    open();
    expect(screen.getByRole("heading", { name: "What are we getting done?" })).toBeInTheDocument();
    expect(screen.getByText("Where")).toBeInTheDocument();
    expect(screen.getByText("How long")).toBeInTheDocument();
    expect(screen.getByText("Mode")).toBeInTheDocument();
  });

  it("carries the owner's info tips on the rows", () => {
    open();
    expect(screen.getByRole("button", { name: "About Where" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "About How long" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "About Mode" })).toBeInTheDocument();
  });

  it("hands over the same SessionSetup as the composer", async () => {
    const user = userEvent.setup();
    const onStart = open();
    await user.type(screen.getByRole("textbox", { name: "What are we getting done?" }), "Thesis");
    await user.click(screen.getByRole("radio", { name: "Focused" }));
    await user.click(screen.getByRole("button", { name: /Start session/ }));
    expect(onStart).toHaveBeenCalledWith({
      goal: "Thesis",
      where: "device",
      minutes: 25,
      mode: "focused",
      keyNames: expect.any(Array),
    });
  });

  it("removes the mode and the Watching-for line for an offline session", async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole("radio", { name: "Offline" }));
    expect(screen.queryByText("Mode")).not.toBeInTheDocument();
    expect(screen.queryByText("Watching for")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "About Mode" })).not.toBeInTheDocument();
  });

  it("keeps the Watching-for row's place before a goal is typed", () => {
    open();
    const row = document.querySelector("[data-watching]");
    expect(row).not.toBeNull();
    expect(row?.textContent).toBe("");
  });

  it("tops the slider out at the configured maximum", () => {
    open({ maxMinutes: 45 });
    const slider = screen.getByRole("slider", { name: "How long" });
    expect(slider).toHaveAttribute("max", "5");
    const steps = [...document.querySelectorAll(".setup-time__steps li")].map(
      (step) => step.textContent,
    );
    expect(steps).toEqual(["5", "10", "15", "25", "30", "45"]);
    expect(screen.getByRole("textbox", { name: "Minutes" })).toHaveValue("25");
  });

  it("announces the slider's value in minutes, not in steps", () => {
    open();
    // The slider runs over evenly spaced indices; the thumb says the minutes.
    expect(screen.getByRole("slider", { name: "How long" })).toHaveAttribute(
      "aria-valuetext",
      "25 minutes",
    );
  });

  it("announces the minutes the user typed, even between or above the steps", () => {
    open({ defaults: { ...DEFAULT_SETUP, minutes: 40 } });
    // 40 snaps the thumb to 45; the session, and the spoken value, are 40.
    expect(screen.getByRole("slider", { name: "How long" })).toHaveAttribute(
      "aria-valuetext",
      "40 minutes",
    );
    cleanup();
    open({ defaults: { ...DEFAULT_SETUP, minutes: 120 } });
    expect(screen.getByRole("slider", { name: "How long" })).toHaveAttribute(
      "aria-valuetext",
      "120 minutes",
    );
  });

  it("says only that a session is running when another one is", () => {
    open({ running: "Thesis chapter 3" });
    expect(screen.getByText("A session is in progress")).toBeInTheDocument();
    expect(screen.getByText("Thesis chapter 3")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "What are we getting done?" })).toBeNull();
  });
});
