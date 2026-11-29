import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { BuddySetupStep } from "./BuddySetupStep";
import { SpeechStep } from "./SpeechStep";

// jsdom has no matchMedia and no layout: stub what the steps and the trail measure.
beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  const proto = SVGElement.prototype as unknown as Record<string, unknown>;
  proto.getTotalLength ??= () => 100;
  proto.getPointAtLength ??= () => ({ x: 0, y: 0 });
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});

afterEach(cleanup);

describe("SpeechStep (PRD 9.1 step 4)", () => {
  it("offers Install before, and Continue once the pack is in", () => {
    const { rerender } = render(<SpeechStep phase="before" />);
    expect(screen.getByRole("button", { name: "Install" })).toBeTruthy();
    rerender(<SpeechStep phase="installing" />);
    expect(screen.queryByRole("button", { name: "Install" })).toBeNull();
    expect(screen.getByText("Chrome may ask you to confirm.")).toBeTruthy();
    rerender(<SpeechStep phase="done" />);
    expect(screen.getByRole("button", { name: "Continue" })).toBeTruthy();
  });

  it("lets a failed install be tried again or skipped", () => {
    render(<SpeechStep phase="failed" />);
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Skip" })).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("voice input off");
    const eri = document.querySelector(".trail__eri picture[data-active] img");
    expect(eri?.getAttribute("src")).toContain("eri-oops");
  });
});

describe("BuddySetupStep (PRD 9.1 step 5)", () => {
  it("continues with the defaults when nothing was changed", () => {
    const onContinue = vi.fn();
    render(<BuddySetupStep onContinue={onContinue} />);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(onContinue).toHaveBeenCalledWith({ name: "Friend", avatar: { kind: "eri" } });
  });

  it("draws Eri as a head and shoulders in the picker", () => {
    render(<BuddySetupStep />);
    const cell = screen.getAllByRole("option")[0]?.querySelector("img");
    expect(cell?.getAttribute("src")).toContain("eri-head-calm");
    expect(cell?.getAttribute("srcset")).toContain("eri-head-calm-256w.avif");
  });

  it("hands back the typed name, and offers Eri as the first avatar", () => {
    const onContinue = vi.fn();
    render(<BuddySetupStep onContinue={onContinue} />);
    fireEvent.change(screen.getByRole("textbox", { name: "Buddy calls you" }), {
      target: { value: " Tola " },
    });
    const options = screen.getAllByRole("option");
    expect(options[0]?.getAttribute("aria-label")).toBe("Eri");
    expect(options[0]?.getAttribute("aria-selected")).toBe("true");
    expect(options[1]?.getAttribute("aria-label")).toBe("Character 1");
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(onContinue.mock.calls[0]?.[0].name).toBe("Tola");
  });
});
