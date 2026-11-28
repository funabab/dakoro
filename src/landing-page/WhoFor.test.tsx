import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePrefersReducedMotion } from "./FilmDialog";
import { WhoFor } from "./WhoFor";

afterEach(() => {
  cleanup();
});

function setMatchMedia(reduce: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("reduce") ? reduce : query.includes("fine"),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    })),
  });
}

function Probe() {
  const reduced = usePrefersReducedMotion();
  return <p>{reduced ? "reduced" : "full motion"}</p>;
}

beforeEach(() => {
  setMatchMedia(false);
});

describe("WhoFor marquee", () => {
  it("pauses and resumes both rows from the labelled toggle", async () => {
    const user = userEvent.setup();
    render(<WhoFor />);
    const toggle = screen.getByRole("button", { name: "Pause tasks" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    await user.click(toggle);
    expect(screen.getByRole("button", { name: "Play tasks" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("hides the duplicated copy from assistive tech", () => {
    render(<WhoFor />);
    const copies = screen.getAllByText("Paying the electricity bill");
    expect(copies).toHaveLength(2);
    expect(copies[1]?.closest("[aria-hidden]")).toHaveAttribute("aria-hidden", "true");
  });

  it("hides the pause toggle under reduced motion", () => {
    setMatchMedia(true);
    render(<WhoFor />);
    expect(screen.queryByRole("button", { name: /tasks/ })).not.toBeInTheDocument();
  });
});

describe("usePrefersReducedMotion", () => {
  it("reports full motion by default", () => {
    render(<Probe />);
    expect(screen.getByText("full motion")).toBeInTheDocument();
  });

  it("reports reduced motion when the OS asks for it", () => {
    setMatchMedia(true);
    render(<Probe />);
    expect(screen.getByText("reduced")).toBeInTheDocument();
  });
});
