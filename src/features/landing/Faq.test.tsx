import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Faq } from "./Faq";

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

describe("Faq Eri", () => {
  it("is an accessible button that rotates lines on click", async () => {
    const user = userEvent.setup();
    render(<Faq />);
    const eri = screen.getByRole("button", { name: "Say hi to Eri" });
    expect(screen.getByText(/^Pick a question\. I'll wait\.$/)).toBeInTheDocument();
    await user.click(eri);
    expect(
      await screen.findByText(/^Someone beside you\. That's the trick\.$/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Eri says:/)).toHaveTextContent(/Someone beside you/);
    await user.click(eri);
    expect(
      await screen.findByText(/^Real people first\. Buddy's the backup\.$/),
    ).toBeInTheDocument();
  });

  it("shows the opened question's line and resets the rotation", async () => {
    const user = userEvent.setup();
    render(<Faq />);
    const eri = screen.getByRole("button", { name: "Say hi to Eri" });
    await user.click(eri);
    await user.click(eri);
    await user.click(screen.getByRole("button", { name: "Does Buddy see my screen?" }));
    expect(
      await screen.findByText(/^Only while you share\. Pictures stay on your laptop\.$/),
    ).toBeInTheDocument();
  });
});
