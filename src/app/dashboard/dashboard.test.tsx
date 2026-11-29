import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ERI_AVATAR } from "../auth/buddy-profile";
import { Dashboard } from "./Dashboard";
import type { DashboardData } from "./types";

afterEach(cleanup);

const EMPTY: DashboardData = {
  name: "Friend",
  avatar: ERI_AVATAR,
  streak: 0,
  doneToday: false,
  checkIns: [],
  today: "2026-11-29",
  upcoming: [],
  activity: [],
};

describe("Dashboard (first visit)", () => {
  it("greets the user and asks the landing's closing question", () => {
    render(<Dashboard data={EMPTY} hour={19} />);
    expect(screen.getByText("good evening, Friend")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "What are we getting done today?" }),
    ).toBeInTheDocument();
  });

  it("shows an Eri in every empty card", () => {
    render(<Dashboard data={EMPTY} hour={19} />);
    expect(screen.getByText("Your first square is waiting")).toBeInTheDocument();
    expect(screen.getByText("No routines yet")).toBeInTheDocument();
    expect(screen.getByText("Nothing here yet")).toBeInTheDocument();
  });

  it("leaves out the undecided goal field and Again chips", () => {
    render(<Dashboard data={EMPTY} hour={19} />);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByText(/Again:/)).not.toBeInTheDocument();
  });

  it("keeps the actions visible but disabled until they exist", () => {
    render(<Dashboard data={EMPTY} hour={19} />);
    expect(screen.getByRole("button", { name: "Start session" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Create a routine" })).toBeDisabled();
    expect(screen.getByRole("group", { name: "Start session" })).toBeInTheDocument();
  });
});
