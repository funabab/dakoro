import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FilmDialog, useFilmDialog } from "./FilmDialog";

afterEach(() => {
  cleanup();
});

function setMatchMedia(matches: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("reduce") ? matches : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    })),
  });
}

function Harness() {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialog = useFilmDialog(triggerRef);
  return (
    <>
      <button
        onClick={() => {
          dialog.open();
        }}
        ref={triggerRef}
        type="button"
      >
        Play the Dakoro demo
      </button>
      <FilmDialog dialog={dialog} />
    </>
  );
}

beforeEach(() => {
  setMatchMedia(false);
});

describe("FilmDialog", () => {
  it("mounts the YouTube iframe only while open and returns focus on close", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    expect(screen.queryByTitle("Meet Dakoro")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Play the Dakoro demo" }));
    const iframe = await screen.findByTitle("Meet Dakoro");
    expect(iframe).toHaveAttribute("src", expect.stringContaining("youtube-nocookie.com/embed/"));
    expect(iframe).toHaveAttribute("src", expect.stringContaining("autoplay=1"));
    expect(screen.getByText(/Placeholder film:/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => {
      expect(screen.queryByTitle("Meet Dakoro")).not.toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "Play the Dakoro demo" })).toHaveFocus();
  });

  it("closes on Escape", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Play the Dakoro demo" }));
    await screen.findByTitle("Meet Dakoro");
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByTitle("Meet Dakoro")).not.toBeInTheDocument();
    });
  });

  it("credits the placeholder film with its licence", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Play the Dakoro demo" }));
    await screen.findByTitle("Meet Dakoro");
    const licence = screen.getByRole("link", { name: "CC BY 4.0" });
    expect(licence).toHaveAttribute("href", expect.stringContaining("creativecommons.org"));
  });
});
