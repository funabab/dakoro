import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LandingCta } from "./LandingCta";

afterEach(() => {
  cleanup();
});

function setUserAgentData(value: { brands: { brand: string }[]; mobile: boolean } | undefined) {
  Object.defineProperty(window.navigator, "userAgentData", {
    configurable: true,
    value,
  });
}

beforeEach(() => {
  vi.unstubAllGlobals();
  setUserAgentData(undefined);
});

describe("LandingCta", () => {
  it("prerenders Meet Buddy to /app (no effects run on the server)", () => {
    const html = renderToString(<LandingCta />);
    expect(html).toContain('href="/app"');
    expect(html).toContain("Meet Buddy");
    expect(html).not.toContain("Get the link");
  });

  it("keeps Meet Buddy on desktop Chrome after mount", async () => {
    setUserAgentData({
      brands: [{ brand: "Chromium" }, { brand: "Google Chrome" }, { brand: "Not-A.Brand" }],
      mobile: false,
    });
    render(<LandingCta />);
    await waitFor(() => {
      expect(screen.getByRole("link", { name: "Meet Buddy" })).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: "Get the link" })).not.toBeInTheDocument();
  });

  it("keeps Meet Buddy on another desktop Chromium browser", async () => {
    setUserAgentData({
      brands: [{ brand: "Chromium" }, { brand: "Microsoft Edge" }, { brand: "Not-A.Brand" }],
      mobile: false,
    });
    render(<LandingCta />);
    await waitFor(() => {
      expect(screen.getByRole("link", { name: "Meet Buddy" })).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: "Get the link" })).not.toBeInTheDocument();
  });

  it("swaps to Get the link on other browsers and opens the panel", async () => {
    const user = userEvent.setup();
    render(<LandingCta />);
    const toggle = await screen.findByRole("button", { name: "Get the link" });
    expect(screen.queryByRole("link", { name: "Meet Buddy" })).not.toBeInTheDocument();

    await user.click(toggle);
    expect(await screen.findByText(/Dakoro runs in Chrome on a computer/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy link" })).toBeInTheDocument();
  });

  it("confirms after the link is copied", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(window.navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    render(<LandingCta />);
    await user.click(await screen.findByRole("button", { name: "Get the link" }));
    await user.click(await screen.findByRole("button", { name: "Copy link" }));
    expect(await screen.findByRole("button", { name: "Link copied" })).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/`);
  });
});
