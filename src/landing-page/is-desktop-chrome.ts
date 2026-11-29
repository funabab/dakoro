/**
 * "Desktop Chrome" detection for the landing-page call to action.
 *
 * Desktop Chrome is the only browser that runs sessions (Chrome's built-in
 * AI), so it gets "Meet Buddy" (straight into /app). Phones and other
 * browsers get "Get the link" (a panel with a copy-link). The prerendered
 * and first render always show "Meet Buddy" so hydration matches; the swap
 * happens client-side after mount.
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
 * Decide whether the visitor is on desktop Chrome.
 *
 * Prefers User-Agent Client Hints (`Google Chrome` brand plus
 * `mobile === false`); falls back to parsing the UA string, where desktop
 * Chrome is a `Chrome/` token without mobile OS markers or other
 * Chromium-based browsers (Edge, Opera, Vivaldi, Brave).
 */
export function isDesktopChrome(hints: DesktopChromeHints = {}): boolean {
  const { brands, mobile, userAgent = "" } = hints;

  if (brands && brands.length > 0) {
    return brands.some((entry) => entry.brand === "Google Chrome") && mobile === false;
  }

  if (!/Chrome\//.test(userAgent)) {
    return false;
  }
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(userAgent)) {
    return false;
  }
  if (/Edg\/|EdgA\/|OPR\/|Opera|Vivaldi|Brave/i.test(userAgent)) {
    return false;
  }
  return true;
}
