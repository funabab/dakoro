import { useSyncExternalStore } from "react";

/**
 * Reduced motion, from two sources (PRD 9.15): the operating system's
 * `prefers-reduced-motion`, and the account's own "Reduce motion: Always"
 * setting, which Settings writes as `data-motion="reduce"` on `<html>`.
 * Anything that moves asks here, so the setting calms the same things the
 * system preference does: award celebrations and confetti, Buddy's emoji,
 * and transitions. The stylesheet repeats the rule for CSS animations
 * (`tokens.css`).
 */
export type MotionPreference = "system" | "always";

/** Remembered per device so the first paint is already calm. */
export const MOTION_STORAGE_KEY = "dakoro-motion";

const REDUCE = "(prefers-reduced-motion: reduce)";
const listeners = new Set<() => void>();

function systemReduces(): boolean {
  // No `matchMedia` (a test environment) counts as reduced: nothing moves.
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return true;
  return window.matchMedia(REDUCE).matches;
}

function settingReduces(): boolean {
  return typeof document !== "undefined" && document.documentElement.dataset.motion === "reduce";
}

/** Whether motion should be calmed right now. */
export function prefersReducedMotion(): boolean {
  return settingReduces() || systemReduces();
}

/** Applies the account's choice to this page and remembers it for the next load. */
export function setMotionPreference(preference: MotionPreference): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (preference === "always") root.dataset.motion = "reduce";
  else delete root.dataset.motion;
  try {
    if (preference === "always") window.localStorage.setItem(MOTION_STORAGE_KEY, "always");
    else window.localStorage.removeItem(MOTION_STORAGE_KEY);
  } catch {
    // The choice still applies to this tab.
  }
  for (const listener of listeners) listener();
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  const media = typeof window.matchMedia === "function" ? window.matchMedia(REDUCE) : null;
  media?.addEventListener("change", onChange);
  return () => {
    listeners.delete(onChange);
    media?.removeEventListener("change", onChange);
  };
}

/** Follows both the system preference and the account's setting, live. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, prefersReducedMotion, () => false);
}
