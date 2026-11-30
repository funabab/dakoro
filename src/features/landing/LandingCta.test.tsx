import { cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { LandingCta } from "./LandingCta";

afterEach(() => {
  cleanup();
});

describe("LandingCta", () => {
  it("prerenders Meet Buddy to /app", () => {
    const html = renderToString(<LandingCta />);
    expect(html).toContain('href="/app"');
    expect(html).toContain("Meet Buddy");
  });

  it("offers Meet Buddy in any browser, with no Get the link fallback", () => {
    // jsdom reports no browser brand at all, which used to get the fallback.
    render(<LandingCta />);
    expect(screen.getByRole("link", { name: "Meet Buddy" })).toHaveAttribute("href", "/app");
    expect(screen.queryByRole("button", { name: "Get the link" })).not.toBeInTheDocument();
  });
});
