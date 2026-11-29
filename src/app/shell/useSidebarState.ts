import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "dakoro-sidebar";

function readStored(): boolean | null {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value === "collapsed" ? true : value === "expanded" ? false : null;
  } catch {
    return null;
  }
}

/**
 * Whether the sidebar is collapsed to its icon rail. The choice is
 * remembered per device (localStorage, not the account: it's about this
 * screen's width, not the person), and Cmd/Ctrl+B toggles it.
 */
export function useSidebarState(initial?: boolean) {
  const [collapsed, setCollapsed] = useState(() => initial ?? readStored() ?? false);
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
      if (event.altKey || event.shiftKey) return;
      event.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggle]);
  return { collapsed, toggle };
}
