import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AccountSection, ModelsSection, NotificationsSection } from "./sections-system";
import { TimeZoneSection } from "./sections-you";
import { DEFAULT_SETTINGS, VOICES } from "./types";

const settings = { settings: DEFAULT_SETTINGS, onChange: () => {} };

afterEach(cleanup);

describe("settings (PRD 9.15)", () => {
  it("gives a guest no sign-out, only sign-in and Delete my data", () => {
    render(<AccountSection account={{ kind: "guest" }} />);
    expect(screen.queryByRole("button", { name: /sign out/i })).toBeNull();
    expect(screen.getByRole("button", { name: "Sign in with Google" })).toBeTruthy();
    expect(screen.getByText("Delete my data")).toBeTruthy();
  });

  it("shows a signed-in user who they are, Sign out and Delete my account and data", () => {
    render(
      <AccountSection account={{ kind: "google", name: "Tola", email: "tola@example.com" }} />,
    );
    expect(screen.getByText("tola@example.com")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy();
    expect(screen.getByText("Delete my account and data")).toBeTruthy();
  });

  it("says when the time zone can next change instead of offering a change", () => {
    render(
      <TimeZoneSection
        state={{ zone: "Africa/Lagos", lockedUntil: "14 December", nextAfterChange: "29 December" }}
      />,
    );
    expect(screen.getByText("You can change it again from 14 December")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Change" }).hasAttribute("disabled")).toBe(true);
  });

  it("offers a test notification only when notifications are on", () => {
    const { rerender } = render(<NotificationsSection {...settings} status="on" />);
    expect(screen.getByRole("button", { name: "Send a test notification" })).toBeTruthy();
    rerender(<NotificationsSection {...settings} status="off" />);
    expect(screen.getByRole("button", { name: "Turn on" })).toBeTruthy();
    rerender(<NotificationsSection {...settings} status="blocked" />);
    expect(
      screen.getByRole("button", { name: "Send a test notification" }).hasAttribute("disabled"),
    ).toBe(true);
  });

  it("offers Download only for a model that is missing, and never Remove", () => {
    render(
      <ModelsSection
        {...settings}
        models={[
          { id: "nano", name: "Gemini Nano", use: "Buddy's thinking", status: "ready" },
          { id: "voice", name: "Phonon", use: "Buddy's voice", status: "missing" },
          { id: "speech", name: "Chrome's speech pack", use: "Your voice", status: "failed" },
        ]}
      />,
    );
    expect(screen.getByText(/On this computer/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Gemini Nano/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /remove/i })).toBeNull();
    expect(screen.getByRole("button", { name: "Download Phonon" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Try downloading Chrome's speech pack" }),
    ).toBeTruthy();
  });

  it("lists 37 voices (PRD 9.15)", () => {
    expect(VOICES).toHaveLength(37);
    expect(new Set(VOICES.map((voice) => voice.id)).size).toBe(37);
  });
});
