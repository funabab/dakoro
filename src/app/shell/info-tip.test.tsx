import { readFileSync } from "node:fs";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { InfoTip } from "./InfoTip";
import { TIPS, type Tip } from "./tips";

afterEach(cleanup);

/** The declarations of the first rule whose selector list includes `selector`. */
function rule(css: string, selector: string) {
  const found = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(([, selectors = ""]) =>
    selectors
      .split(",")
      .map((part) => part.replace(/\/\*[\s\S]*?\*\//g, "").trim())
      .includes(selector),
  );
  return found?.[2] ?? "";
}

describe("info tips", () => {
  it("never break a word across lines (owner: 'never' was split as 'ne/ver')", () => {
    const css = readFileSync("src/app/styles/page.css", "utf8");
    for (const selector of [".info-tip__text", ".info-tip__text *"]) {
      const style = rule(css, selector);
      expect(style).toMatch(/word-break:\s*normal/);
      expect(style).toMatch(/overflow-wrap:\s*normal/);
      expect(style).toMatch(/hyphens:\s*manual/);
    }
    expect(css).not.toMatch(/info-tip[^}]*\{[^}]*(break-all|anywhere|break-word)/);
  });

  it("names its button after the label it explains", () => {
    render(<InfoTip about="Mode">{TIPS.mode}</InfoTip>);
    expect(screen.getByRole("button", { name: "About Mode" })).toBeTruthy();
  });

  it("keeps every tip short: at most about 200 characters and two sentences or four lines", () => {
    for (const [key, tip] of Object.entries(TIPS) as [string, Tip][]) {
      const text =
        typeof tip === "string"
          ? tip
          : [tip.lead ?? "", ...tip.items.map((item) => item.join(" "))].join(" ");
      expect(text.length, key).toBeLessThanOrEqual(200);
      if (typeof tip !== "string") expect(tip.items.length, key).toBeLessThanOrEqual(4);
    }
  });
});
