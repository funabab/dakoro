import { describe, expect, it } from "vitest";
import { isDesktopChrome } from "./is-desktop-chrome";

const DESKTOP_CHROME_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const DESKTOP_CHROME_BRANDS = [
  { brand: "Chromium" },
  { brand: "Google Chrome" },
  { brand: "Not-A.Brand" },
];

describe("isDesktopChrome", () => {
  it("accepts desktop Chrome client hints", () => {
    expect(isDesktopChrome({ brands: DESKTOP_CHROME_BRANDS, mobile: false })).toBe(true);
  });

  it("rejects Chrome on a phone via client hints", () => {
    expect(isDesktopChrome({ brands: DESKTOP_CHROME_BRANDS, mobile: true })).toBe(false);
  });

  it("rejects Edge, which reports Chromium but not the Chrome brand", () => {
    expect(
      isDesktopChrome({
        brands: [{ brand: "Chromium" }, { brand: "Microsoft Edge" }],
        mobile: false,
      }),
    ).toBe(false);
  });

  it("accepts a desktop Chrome UA string without client hints", () => {
    expect(isDesktopChrome({ userAgent: DESKTOP_CHROME_UA })).toBe(true);
  });

  it("rejects a Chrome-on-Android UA string", () => {
    expect(
      isDesktopChrome({
        userAgent:
          "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
      }),
    ).toBe(false);
  });

  it("rejects desktop Edge, Opera and Brave UA strings", () => {
    const edge =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0";
    const opera =
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 OPR/115.0.0.0";
    expect(isDesktopChrome({ userAgent: edge })).toBe(false);
    expect(isDesktopChrome({ userAgent: opera })).toBe(false);
    expect(isDesktopChrome({ userAgent: `${DESKTOP_CHROME_UA} Brave/131` })).toBe(false);
  });

  it("rejects Safari and Firefox", () => {
    expect(
      isDesktopChrome({
        userAgent:
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
      }),
    ).toBe(false);
    expect(
      isDesktopChrome({
        userAgent:
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:132.0) Gecko/20100101 Firefox/132.0",
      }),
    ).toBe(false);
  });

  it("prefers client hints over a conflicting UA string", () => {
    expect(
      isDesktopChrome({
        brands: DESKTOP_CHROME_BRANDS,
        mobile: true,
        userAgent: DESKTOP_CHROME_UA,
      }),
    ).toBe(false);
  });
});
