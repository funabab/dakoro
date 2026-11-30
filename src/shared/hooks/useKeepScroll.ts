import { useCallback, useRef } from "react";

/**
 * Keeps the page where it was while a menu or popover is open.
 *
 * An open menu locks the page's scrolling (`overflow: hidden` on the root),
 * so the user cannot scroll behind it. That lock does not stop a scroll made
 * by script: `scrollIntoView`, a browser's "scroll to the focused element",
 * or an automation tool reaching for a menu item all still move the page,
 * and it then stays moved after the menu closes (review: choosing a place in
 * the dashboard composer left the header off screen). Since nothing the user
 * does can scroll the page while the menu is open, any move in that time is
 * unwanted: the position at opening is put back when it closes.
 *
 * Pass the returned function as the menu's `onOpenChange`.
 */
export function useKeepScroll(): (open: boolean) => void {
  const opened = useRef<{ x: number; y: number } | null>(null);
  return useCallback((open: boolean) => {
    if (typeof window === "undefined") return;
    if (open) {
      opened.current = { x: window.scrollX, y: window.scrollY };
      return;
    }
    const at = opened.current;
    opened.current = null;
    if (!at) return;
    if (window.scrollX === at.x && window.scrollY === at.y) return;
    window.scrollTo({ left: at.x, top: at.y, behavior: "instant" });
  }, []);
}
