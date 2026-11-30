import { cleanup, render, screen, within } from "@testing-library/react";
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
  // jsdom has no IntersectionObserver; Motion's whileInView needs one.
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    },
  );
});

describe("WhoFor marquee", () => {
  it("has no pause button (owner decision; hover pauses instead)", () => {
    render(<WhoFor />);
    expect(screen.queryByRole("button", { name: /pause/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Say hi to Eri" })).toBeInTheDocument();
  });

  it("keeps Eri beside the headline so it inherits the statement size", () => {
    // Regression: the button once sat outside the h2, where 0.95em resolved
    // against body text and Eri shrank to ~16px. The wrapper carries the
    // statement size for the sibling button (the sweep script asserts ≥40px).
    render(<WhoFor />);
    const heading = screen.getByRole("heading", { name: /For anyone/ });
    const eri = screen.getByRole("button", { name: "Say hi to Eri" });
    expect(
      within(heading).queryByRole("button", { name: "Say hi to Eri" }),
    ).not.toBeInTheDocument();
    expect(eri.closest(".t-statement")).not.toBeNull();
  });

  it("names the heading and its section without the Eri button", () => {
    // WCAG 1.3.1/2.4.6: a heading containing a button loses its role in
    // Chrome, and the section's name would then include "Say hi to Eri".
    render(<WhoFor />);
    const name = /^For anyone who.d rather not do it alone\.$/;
    expect(screen.getByRole("heading", { level: 2, name })).toBeInTheDocument();
    const region = screen.getByRole("region", { name });
    expect(region).toHaveAccessibleName(name);
  });

  it("rotates Eri lines on click and announces them", async () => {
    const user = userEvent.setup();
    render(<WhoFor />);
    const eri = screen.getByRole("button", { name: "Say hi to Eri" });
    expect(screen.queryByText(/^Let.s do this\.$/)).not.toBeInTheDocument();
    await user.click(eri);
    expect(screen.getByText(/^Let.s do this\.$/)).toBeInTheDocument();
    expect(screen.getByText(/Eri says:/)).toHaveTextContent(/do this/);
    await user.click(eri);
    expect(screen.getByText(/^One task at a time\.$/)).toBeInTheDocument();
    for (let i = 0; i < 4; i += 1) {
      await user.click(eri);
    }
    expect(screen.getByText(/^You.ve got this\.$/)).toBeInTheDocument();
    await user.click(eri);
    expect(screen.getByText(/^Let.s do this\.$/)).toBeInTheDocument();
  });

  it("hides the duplicated copy from assistive tech", () => {
    render(<WhoFor />);
    const copies = screen.getAllByText("Paying the electricity bill");
    expect(copies).toHaveLength(2);
    expect(copies[1]?.closest("[aria-hidden]")).toHaveAttribute("aria-hidden", "true");
  });

  it("labels both task rows for screen readers", () => {
    render(<WhoFor />);
    expect(
      screen.getByRole("list", { name: "Things people do on the computer" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("list", { name: "Things people do away from the computer" }),
    ).toBeInTheDocument();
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
