import { cleanup, render, screen } from "@testing-library/react";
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
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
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
