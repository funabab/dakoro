import { readFileSync } from "node:fs";
import { resolve } from "node:path";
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
    render(<InfoTip content={{ text: "A check-in point, not a deadline." }} label="How long" />);
    expect(screen.getByRole("button", { name: "About How long" })).toBeInTheDocument();
  });

  it("shows the text on keyboard focus on a desktop", async () => {
    vi.spyOn(window, "matchMedia").mockImplementation(media(false));
    const user = userEvent.setup();
    render(<InfoTip content={{ text: "Nudges depend on the mode." }} label="Mode" />);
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
    render(
      <InfoTip content={{ text: "Words Buddy looks for on your screen." }} label="Watching for" />,
    );

    // A tooltip trigger would never open here; tap gets the same text.
    expect(screen.queryByRole("tooltip")).toBeNull();
    const button = screen.getByRole("button", { name: "About Watching for" });
    await user.click(button);
    expect(await screen.findByText("Words Buddy looks for on your screen.")).toBeVisible();
    expect(button).toHaveAttribute("aria-expanded", "true");

    await user.keyboard("{Escape}");
    await waitFor(() => expect(button).toHaveAttribute("aria-expanded", "false"));
  });

  it("puts a structured tip's items on their own lines", async () => {
    vi.spyOn(window, "matchMedia").mockImplementation(media(false));
    const user = userEvent.setup();
    render(
      <InfoTip
        content={{
          lead: "How Buddy reacts when you drift.",
          items: [
            { label: "Relaxed", text: "never nudges." },
            { label: "Focused", text: "nudges after 2 minutes off task." },
            { label: "Locked in", text: "nudges sooner." },
          ],
        }}
        label="Mode"
      />,
    );
    await user.tab();
    const tip = await screen.findByRole("tooltip", {}, { timeout: 3000 });
    expect(tip).toHaveTextContent("How Buddy reacts when you drift.");
    const terms = tip.querySelectorAll("dt");
    expect([...terms].map((term) => term.textContent)).toEqual(["Relaxed", "Focused", "Locked in"]);
    for (const term of terms) expect(term.nextElementSibling?.tagName).toBe("DD");
  });

  it("keeps the tip inline with its label, adding no line of its own", () => {
    vi.spyOn(window, "matchMedia").mockImplementation(media(false));
    render(
      <p>
        <span className="info-line">
          <span>How long</span>
          <InfoTip content={{ text: "A check-in point." }} label="How long" />
        </span>
      </p>,
    );
    // The button is a sibling of the label, not a block after it.
    expect(screen.getByText("How long").nextElementSibling).toBe(
      screen.getByRole("button", { name: "About How long" }),
    );
  });

  it("never breaks words inside the tip", () => {
    // jsdom applies no stylesheets, so guard the rule at the source: HeroUI's
    // tooltip inherits a break-anywhere rule, and the tip must undo it. The
    // owner saw "never" split as "ne/ver" before this.
    const css = readFileSync(resolve(import.meta.dirname, "styles/info-tip.css"), "utf8");
    const body = css.match(/\.info-tip__body,[\s\S]*?\{([\s\S]*?)\}/)?.[1] ?? "";
    expect(body).toContain("word-break: normal");
    expect(body).toContain("overflow-wrap: normal");
    expect(body).toContain("hyphens: manual");
    expect(css).not.toMatch(/word-break:\s*(break-word|break-all)/);
    // One line box: the icon is exactly 1lh and the row centres its items.
    expect(css).toMatch(/\.info-line[\s\S]*?align-items:\s*center/);
    expect(css).toMatch(/\.info-line \.info-tip[\s\S]*?height:\s*1lh/);
    // HeroUI's icon-only button keeps rows that push the svg down; the row
    // must be the full height so the icon itself centres (owner bug).
    expect(css).toMatch(/\.info-line \.info-tip[\s\S]*?grid-template-rows:\s*100%/);
    // The only allowed break is a single unbreakable token, and it is scoped.
    const breaks = css.split("overflow-wrap: anywhere");
    expect(breaks).toHaveLength(2);
    expect(breaks[0]).toContain(".info-tip__body :is(a, code)");
  });
});
