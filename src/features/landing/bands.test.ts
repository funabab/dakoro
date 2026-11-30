import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "../../design-system/contrast";

/**
 * Section colour bands (styles/bands.css). The literal hex values are read
 * out of the stylesheets so this test pins exactly what ships: every
 * settled band must keep AA (>= 4.5:1) for the text set on it, in both
 * themes.
 */
const BANDS_CSS = readFileSync(join(__dirname, "styles", "bands.css"), "utf8");
const TOKENS_CSS = readFileSync(join(__dirname, "..", "..", "design-system", "tokens.css"), "utf8");

/** Literal hexes assigned to `--name`: light value first, dark override second. */
function hexVars(css: string, name: string): [string, string | undefined] {
  const matches = [...css.matchAll(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`, "g"))].map(
    (m) => m[1],
  );
  if (!matches[0]) {
    throw new Error(`--${name} literal hex not found`);
  }
  return [matches[0], matches[1]];
}

// Light and dark foregrounds: the two --foreground assignments in tokens.css.
const [lightText, darkText] = hexVars(TOKENS_CSS, "foreground");
if (!lightText || !darkText) {
  throw new Error("expected light and dark --foreground literals in design-system/tokens.css");
}

// Plum band: light value, then the dark-theme override in bands.css.
const [plumLight, plumDark] = hexVars(BANDS_CSS, "band-plum");
if (!plumLight || !plumDark) {
  throw new Error("expected light and dark --band-plum literals in styles/bands.css");
}

describe("landing section bands", () => {
  it("keeps AA contrast for text on every settled band", () => {
    const night = hexVars(BANDS_CSS, "band-night")[0];

    // Who-for plum field: statement ink, light and dark.
    expect(contrastRatio(lightText, plumLight)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(darkText, plumDark)).toBeGreaterThanOrEqual(4.5);

    // Privacy night field: the section runs dark tokens in both themes, so
    // its text is the dark foreground / --l-on-art on night.
    expect(contrastRatio(darkText, night)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#faf0e6", night)).toBeGreaterThanOrEqual(4.5);
  });
});
