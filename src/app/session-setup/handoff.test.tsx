import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SessionPlaceholder } from "../../routes/app.session";
import { readSessionSetup, rememberSessionSetup } from "./handoff";

const SETUP = {
  goal: "Finish lesson 4",
  where: "device" as const,
  minutes: 25,
  mode: "focused" as const,
  keyNames: ["lesson 4", "course page"],
};

beforeEach(() => {
  window.sessionStorage.clear();
});

afterEach(cleanup);

describe("the setup hand-off", () => {
  it("keeps the setup the session screen reads", () => {
    rememberSessionSetup(SETUP);
    expect(readSessionSetup()).toEqual(SETUP);
  });

  it("ignores anything that is not a session setup", () => {
    window.sessionStorage.setItem("dakoro.pending-session", JSON.stringify({ goal: 3 }));
    expect(readSessionSetup()).toBeNull();
    window.sessionStorage.setItem("dakoro.pending-session", "not json");
    expect(readSessionSetup()).toBeNull();
  });
});

describe("the session placeholder", () => {
  it("shows exactly what setup handed over", () => {
    rememberSessionSetup(SETUP);
    render(<SessionPlaceholder />);
    expect(screen.getByRole("heading", { name: "Sessions are coming next" })).toBeInTheDocument();
    expect(screen.getByText("Finish lesson 4")).toBeInTheDocument();
    expect(screen.getByText("This device")).toBeInTheDocument();
    expect(screen.getByText("25 minutes")).toBeInTheDocument();
    expect(screen.getByText("Focused")).toBeInTheDocument();
    expect(screen.getByText("lesson 4, course page")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back to dashboard" })).toBeInTheDocument();
  });

  it("leaves the mode out of an offline session", () => {
    rememberSessionSetup({ goal: "Tidy the desk", where: "offline", minutes: 15, keyNames: [] });
    render(<SessionPlaceholder />);
    expect(screen.getByText("Offline")).toBeInTheDocument();
    expect(screen.queryByText("Mode")).not.toBeInTheDocument();
    expect(screen.queryByText("Watching for")).not.toBeInTheDocument();
  });

  it("says there is no setup when the screen is opened directly", () => {
    render(<SessionPlaceholder />);
    expect(screen.getByText(/No setup yet/)).toBeInTheDocument();
  });
});
