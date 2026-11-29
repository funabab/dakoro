import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InfoTip } from "./InfoTip";

function media(matches: boolean) {
  return (query: string): MediaQueryList => ({
    matches,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  });
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("InfoTip", () => {
  it("names the button after the label it explains", () => {
    vi.spyOn(window, "matchMedia").mockImplementation(media(false));
    render(<InfoTip label="How long">A check-in point, not a deadline.</InfoTip>);
    expect(screen.getByRole("button", { name: "About How long" })).toBeInTheDocument();
  });

  it("shows the text on keyboard focus on a desktop", async () => {
    vi.spyOn(window, "matchMedia").mockImplementation(media(false));
    const user = userEvent.setup();
    render(<InfoTip label="Mode">Nudges depend on the mode.</InfoTip>);
    const button = screen.getByRole("button", { name: "About Mode" });

    await user.tab();
    expect(button).toHaveFocus();
    expect(await screen.findByRole("tooltip", {}, { timeout: 3000 })).toHaveTextContent(
      "Nudges depend on the mode.",
    );
    expect(button).toHaveAttribute("aria-describedby");
  });

  it("opens a popover on tap where hovering isn't possible", async () => {
    vi.spyOn(window, "matchMedia").mockImplementation(media(true));
    const user = userEvent.setup();
    render(<InfoTip label="Watching for">Words Buddy looks for on your screen.</InfoTip>);

    // A tooltip trigger would never open here; tap gets the same text.
    expect(screen.queryByRole("tooltip")).toBeNull();
    const button = screen.getByRole("button", { name: "About Watching for" });
    await user.click(button);
    expect(await screen.findByText("Words Buddy looks for on your screen.")).toBeVisible();
    expect(button).toHaveAttribute("aria-expanded", "true");

    await user.keyboard("{Escape}");
    await waitFor(() => expect(button).toHaveAttribute("aria-expanded", "false"));
  });

  it("keeps the tip inline with its label, adding no line of its own", () => {
    vi.spyOn(window, "matchMedia").mockImplementation(media(false));
    render(
      <p>
        <span className="info-line">
          <span>How long</span>
          <InfoTip label="How long">A check-in point.</InfoTip>
        </span>
      </p>,
    );
    // The button is a sibling of the label, not a block after it.
    expect(screen.getByText("How long").nextElementSibling).toBe(
      screen.getByRole("button", { name: "About How long" }),
    );
  });
});
