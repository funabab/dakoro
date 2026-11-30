import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CloudLimitDialog, NANO_HAS_NO_LIMIT_LINE } from "./CloudLimitDialog";
import { CLOUD_LIMIT_END_LINE, INTERRUPTED_LINE } from "./copy";
import { outcomeLine } from "./end";
import type { SessionContext } from "./machine/types";

afterEach(cleanup);

describe("CloudLimitDialog", () => {
  it("draws nothing when there is nothing to say", () => {
    render(<CloudLimitDialog kind={null} onClose={vi.fn()} onPrimary={vi.fn()} />);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("explains a stopped session without blame, and offers the dashboard", async () => {
    const onPrimary = vi.fn();
    const onClose = vi.fn();
    render(<CloudLimitDialog kind="watching" onClose={onClose} onPrimary={onPrimary} />);

    const dialog = screen.getByRole("alertdialog", { name: "Buddy has to stop for now" });
    expect(dialog).toHaveTextContent("reached the free limit of the AI that checks your screen");
    expect(dialog).toHaveTextContent("Nothing is wrong with your work.");
    expect(dialog).toHaveTextContent("Screen sharing has stopped");
    expect(dialog).toHaveTextContent("won't count for or against you");
    expect(dialog).toHaveTextContent("try again later");
    // A device with Gemini Nano is not told about a device with Gemini Nano.
    expect(dialog).not.toHaveTextContent(NANO_HAS_NO_LIMIT_LINE);
    expect(dialog.textContent ?? "").not.toMatch(/error|failed|you (should|must|didn't)/i);

    await userEvent.click(screen.getByRole("button", { name: "Stay here" }));
    expect(onClose).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole("button", { name: "Back to dashboard" }));
    expect(onPrimary).toHaveBeenCalledOnce();
  });

  it("says a device with Gemini Nano has no such limit, only where there is none", () => {
    render(<CloudLimitDialog kind="watching" onClose={vi.fn()} onPrimary={vi.fn()} withoutNano />);
    expect(screen.getByRole("alertdialog")).toHaveTextContent(NANO_HAS_NO_LIMIT_LINE);
  });

  it("for the judge, says Buddy will ask instead, with one button", async () => {
    const onPrimary = vi.fn();
    render(<CloudLimitDialog kind="judge" onClose={vi.fn()} onPrimary={onPrimary} />);

    const dialog = screen.getByRole("alertdialog", { name: "Buddy couldn't check this one" });
    expect(dialog).toHaveTextContent("the AI that reviews a session");
    expect(dialog).toHaveTextContent("Nothing is wrong with your work.");
    expect(dialog).toHaveTextContent("Buddy will ask you how it went, and take your word for it.");
    expect(screen.getAllByRole("button")).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: "Okay" }));
    expect(onPrimary).toHaveBeenCalledOnce();
  });
});

describe("the end line of an Interrupted session", () => {
  const interrupted = { outcome: "interrupted" } as SessionContext;

  it("says a technical issue stopped it when the cloud's limit did", () => {
    expect(outcomeLine(interrupted, true)).toBe(CLOUD_LIMIT_END_LINE);
    expect(CLOUD_LIMIT_END_LINE).toContain("not your work");
  });

  it("is the usual line when nobody answered", () => {
    expect(outcomeLine(interrupted)).toBe(INTERRUPTED_LINE);
  });
});
