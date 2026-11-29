import { type ReactNode, useCallback, useState } from "react";
import { UNSAFE_PortalProvider } from "react-aria/PortalProvider";

/**
 * Keeps info tips inside the overlay they open from (owner, 2026-11-29).
 *
 * React Aria portals every tooltip and popover to a body-level container.
 * When that overlay is a modal or drawer, the rest of the page is made inert,
 * and a portal outside it can neither paint above the backdrop nor take a
 * pointer. This provider points its descendants' overlays at the nearest
 * dialog instead, so a tip belongs to the same layer as the thing it
 * explains. Overlays that aren't modals don't need it.
 */
export function OverlayTips({ children }: { children: ReactNode }) {
  const [portal, setPortal] = useState<HTMLElement | null>(null);
  const attach = useCallback((node: HTMLElement | null) => {
    setPortal((node?.closest<HTMLElement>('[role="dialog"]') as HTMLElement | null) ?? null);
  }, []);

  return (
    <UNSAFE_PortalProvider getContainer={() => portal}>
      {children}
      <span aria-hidden="true" hidden ref={attach} />
    </UNSAFE_PortalProvider>
  );
}
