/**
 * "Desktop Chromium browser" detection, for the landing-page call to action
 * and the cloud reader's gate (PRD 8.2, 9.1).
 *
 * A session needs whole-screen sharing and Buddy's floating window, which
 * Chrome and the browsers built on Chromium (Edge, Brave, Opera, Vivaldi)
 * have on a computer. Those browsers get "Meet Buddy" (straight into /app)
 * and, when they have no Gemini Nano, the cloud reader. Phones, Firefox and
 * Safari get "Get the link" (a panel with a copy-link). Until 2026-11-30
 * only Google Chrome itself counted; the owner opened it to the other
 * desktop Chromium browsers once the cloud reader meant Gemini Nano was no
 * longer required. The prerendered and first render always show "Meet
 * Buddy" so hydration matches; the swap happens client-side after mount.
 */

export interface DesktopChromeHints {
  /** `navigator.userAgentData.brands`, when the browser reports them. */
  readonly brands?: readonly { readonly brand: string }[];
  /** `navigator.userAgentData.mobile`, when the browser reports it. */
  readonly mobile?: boolean;
  /** `navigator.userAgent`, used only when client hints are unavailable. */
  readonly userAgent?: string;
}

/**
 * Decide whether the visitor is on a desktop Chromium browser.
 *
 * Prefers User-Agent Client Hints (the `Chromium` brand, which Chrome, Edge,
 * Brave, Opera and Vivaldi all report, plus `mobile === false`); falls back
 * to parsing the UA string, where a desktop Chromium browser has a `Chrome/`
 * token and no mobile OS markers. Firefox and Safari have neither.
 */
export function isDesktopChromium(hints: DesktopChromeHints = {}): boolean {
  const { brands, mobile, userAgent = "" } = hints;

  if (brands && brands.length > 0) {
    return (
      brands.some((entry) => entry.brand === "Chromium" || entry.brand === "Google Chrome") &&
      mobile === false
    );
  }

  if (!/Chrome\//.test(userAgent)) {
    return false;
  }
  return !/Android|iPhone|iPad|iPod|Mobile/i.test(userAgent);
}
