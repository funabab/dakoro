import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SegmentedControl } from "./SegmentedControl";

afterEach(cleanup);

const OPTIONS = [
  { id: "all", label: "All" },
  { id: "sessions", label: "Sessions" },
  { id: "routines", label: "Routines" },
] as const;

function Example({ onChange }: { onChange?: (value: string) => void }) {
  const [value, setValue] = useState<(typeof OPTIONS)[number]["id"]>("all");
  return (
    <SegmentedControl
      label="Show"
      onChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
      options={OPTIONS}
      value={value}
    />
  );
}

describe("the segmented control", () => {
  it("is a labelled radio group and selects with the arrow keys", () => {
    const onChange = vi.fn();
    render(<Example onChange={onChange} />);
    expect(screen.getByRole("radiogroup", { name: "Show" })).toBeTruthy();
    const all = screen.getByRole("radio", { name: "All" });
    expect(all.getAttribute("aria-checked")).toBe("true");
    all.focus();
    fireEvent.keyDown(all, { key: "ArrowRight" });
    expect(onChange).toHaveBeenLastCalledWith("sessions");
    expect(screen.getByRole("radio", { name: "Sessions" }).getAttribute("aria-checked")).toBe(
      "true",
    );
    expect(document.activeElement).toBe(screen.getByRole("radio", { name: "Sessions" }));
  });

  it("wraps at both ends and honours Home and End", () => {
    const onChange = vi.fn();
    render(<Example onChange={onChange} />);
    const all = screen.getByRole("radio", { name: "All" });
    all.focus();
    fireEvent.keyDown(all, { key: "ArrowLeft" });
    expect(onChange).toHaveBeenLastCalledWith("routines");
    fireEvent.keyDown(screen.getByRole("radio", { name: "Routines" }), { key: "End" });
    expect(onChange).toHaveBeenLastCalledWith("routines");
    fireEvent.keyDown(screen.getByRole("radio", { name: "Routines" }), { key: "Home" });
    expect(onChange).toHaveBeenLastCalledWith("all");
  });

  it("leaves other keys alone", () => {
    const onChange = vi.fn();
    render(<Example onChange={onChange} />);
    const all = screen.getByRole("radio", { name: "All" });
    all.focus();
    fireEvent.keyDown(all, { key: "Tab" });
    expect(onChange).not.toHaveBeenCalled();
  });
});
