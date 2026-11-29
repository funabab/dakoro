import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { NEW_ROUTINE, SAMPLE_ROUTINES, SAMPLE_TODAY } from "../preview/sample-routines";
import { RoutineEditor } from "./RoutineEditor";
import { RoutinesPage } from "./RoutinesPage";
import { nameFromGoal } from "./types";

afterEach(cleanup);

describe("the routines page (PRD 9.11)", () => {
  it("lists each routine with its next start, and Join only on the one that is due", () => {
    render(<RoutinesPage routines={SAMPLE_ROUTINES} today={SAMPLE_TODAY} />);
    expect(screen.getByText("Desk tidy")).toBeTruthy();
    expect(screen.getByText("Tomorrow, 21:30")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^Join / })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Join Evening reading" })).toBeTruthy();
    expect(screen.getByText("Missed Thu 07:00")).toBeTruthy();
    expect(screen.getByText("Skipped Sat 18:00")).toBeTruthy();
  });

  it("can't join while offline or while a session is running", () => {
    const { rerender } = render(
      <RoutinesPage offline routines={SAMPLE_ROUTINES} today={SAMPLE_TODAY} />,
    );
    const join = () => screen.getByRole("button", { name: "Join Evening reading" });
    expect(join().hasAttribute("disabled")).toBe(true);
    rerender(<RoutinesPage locked routines={SAMPLE_ROUTINES} today={SAMPLE_TODAY} />);
    expect(join().hasAttribute("disabled")).toBe(true);
  });

  it("shows one way in when there are no routines", () => {
    render(<RoutinesPage routines={[]} today={SAMPLE_TODAY} />);
    expect(screen.getByRole("heading", { name: "No routines yet" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "New routine" })).toHaveLength(1);
  });
});

describe("the routine editor", () => {
  const editor = { defaults: NEW_ROUTINE, maxMinutes: 180, today: SAMPLE_TODAY };

  it("says once that edits apply from the next occurrence, only when editing", () => {
    const { unmount } = render(
      <RoutineEditor
        {...editor}
        isOpen
        onDelete={() => {}}
        onOpenChange={() => {}}
        onSave={() => {}}
        routine={SAMPLE_ROUTINES[2]}
      />,
    );
    expect(screen.getAllByText("Changes apply from the next occurrence.")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Delete Morning reading" })).toBeTruthy();
    unmount();
    render(<RoutineEditor {...editor} isOpen onOpenChange={() => {}} onSave={() => {}} />);
    expect(screen.queryByText("Changes apply from the next occurrence.")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Delete/ })).toBeNull();
  });

  it("keeps Mode in place but off for an offline routine", () => {
    render(
      <RoutineEditor
        {...editor}
        isOpen
        onOpenChange={() => {}}
        onSave={() => {}}
        routine={SAMPLE_ROUTINES[1]}
      />,
    );
    const mode = screen.getByRole("radiogroup", { name: "Mode" });
    expect(mode.querySelectorAll("button[disabled]")).toHaveLength(3);
  });

  it("names a routine from its goal until the user types a name", () => {
    expect(nameFromGoal("Read one chapter")).toBe("Read one chapter");
    expect(nameFromGoal("Tidy my desk, then file the receipts")).toBe("Tidy my desk");
    expect(nameFromGoal("Renew the domain names and check every card on file still works")).toBe(
      "Renew the domain names and…",
    );
  });
});
