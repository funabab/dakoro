import { useEffect, useState } from "react";
import { isDesktopChromium } from "~/lib/device/desktop-chrome";

interface NavigatorWithUserAgentData extends Navigator {
  readonly userAgentData?: {
    readonly brands?: readonly { readonly brand: string }[];
    readonly mobile?: boolean;
  };
}

/**
 * Whether the visitor is on a desktop Chromium browser (Chrome, Edge, Brave,
 * Opera, Vivaldi), decided after mount.
 *
 * Returns `null` on the server and the first client render (callers show
 * "Meet Buddy" until this resolves, so the prerender matches), then `true`
 * or `false` once `navigator` is readable.
 */
export function useDesktopChrome(): boolean | null {
  const [desktop, setDesktop] = useState<boolean | null>(null);

  useEffect(() => {
    const { userAgentData, userAgent } = navigator as NavigatorWithUserAgentData;
    setDesktop(
      isDesktopChromium({
        brands: userAgentData?.brands,
        mobile: userAgentData?.mobile,
        userAgent,
      }),
    );
  }, []);

  return desktop;
}
