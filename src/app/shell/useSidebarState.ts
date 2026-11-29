import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "dakoro-sidebar";

/** The width at which the sidebar shows; below it the phone drawer replaces it. */
export const SIDEBAR_VISIBLE_QUERY = "(min-width: 861px)";

function readStored(): boolean | null {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value === "collapsed" ? true : value === "expanded" ? false : null;
  } catch {
    return null;
  }
}

/** Fields own their keystrokes, including a future goal composer. */
function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target.closest('[contenteditable]:not([contenteditable="false"])')) return true;
  return target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT";
}

/**
 * Whether the sidebar is collapsed to its icon rail. The choice is
 * remembered per device (localStorage, not the account: it's about this
 * screen's width, not the person), and Cmd/Ctrl+B toggles it while the
 * sidebar is on screen and the user isn't typing.
 */
export function useSidebarState() {
  const [collapsed, setCollapsed] = useState(() => readStored() ?? false);
  const toggle = useCallback(() => {
    setCollapsed((value) => {
      try {
        window.localStorage.setItem(STORAGE_KEY, value ? "expanded" : "collapsed");
      } catch {
        // Storage blocked: the choice lasts for this visit only.
      }
      return !value;
    });
  }, []);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "b" || !(event.metaKey || event.ctrlKey)) return;
      if (event.altKey || event.shiftKey || event.defaultPrevented) return;
      if (isEditableTarget(event.target)) return;
      // At phone width the sidebar isn't shown; the drawer owns navigation.
      if (!window.matchMedia(SIDEBAR_VISIBLE_QUERY).matches) return;
      event.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggle]);
  return { collapsed, toggle };
}
