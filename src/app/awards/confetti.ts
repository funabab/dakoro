import { useEffect, useRef } from "react";

/** Plum & Peel: the accent plum, a lighter plum, peel, honey gold and paper. */
const COLOURS = ["#6236b0", "#b79cff", "#e87a4d", "#ecbd3f", "#faf0e6"];

function prefersReducedMotion() {
  // No `matchMedia` (tests) counts as reduced: nothing is drawn.
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return true;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * One short confetti burst behind an award presentation (owner,
 * 2026-11-29), then everything it used is let go.
 *
 * The library is loaded only now, by a dynamic import, so it is in no
 * page's first download. The burst is drawn on a canvas of its own, put
 * first inside `host` so the host's content paints above it; the canvas
 * takes no pointer events and no space. When the last piece has fallen
 * the instance is reset, the canvas removed and the reference dropped.
 * Under reduced motion nothing is loaded or drawn.
 *
 * Returns a function that stops and cleans up early (the dialog closed).
 */
export function burstConfetti(host: HTMLElement, reduced = prefersReducedMotion()): () => void {
  if (reduced) return () => {};
  let cancelled = false;
  let cleanup = () => {};
  void import("canvas-confetti").then(({ default: confetti }) => {
    if (cancelled || !host.isConnected) return;
    const canvas = document.createElement("canvas");
    canvas.className = "award-confetti";
    canvas.setAttribute("aria-hidden", "true");
    // A browser without a 2D context (or a test DOM) gets no burst, not an
    // exception: the celebration is optional.
    if (canvas.getContext("2d") === null) return;
    host.prepend(canvas);
    let fire: ReturnType<typeof confetti.create> | undefined = confetti.create(canvas, {
      resize: true,
      disableForReducedMotion: true,
    });
    cleanup = () => {
      fire?.reset();
      fire = undefined;
      canvas.remove();
      cleanup = () => {};
    };
    const shared = {
      colors: COLOURS,
      particleCount: 46,
      spread: 62,
      startVelocity: 46,
      ticks: 150,
    };
    // Two cannons from the lower corners, crossing behind the dialog.
    const done = Promise.all([
      fire({ ...shared, angle: 62, origin: { x: 0.12, y: 0.82 } }),
      fire({ ...shared, angle: 118, origin: { x: 0.88, y: 0.82 } }),
    ]);
    void done.then(() => cleanup());
  });
  return () => {
    cancelled = true;
    cleanup();
  };
}

/**
 * Plays the burst once for as long as the calling component stays
 * mounted: mount it with the presentation (the dialog's content, the
 * end-of-session awards), not with each step. Give the returned ref to
 * any element inside the presentation; the burst is drawn in the nearest
 * `hostSelector` ancestor, or in that element itself.
 */
export function useAwardConfetti<T extends HTMLElement>(hostSelector?: string) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const host = (hostSelector && element.closest<HTMLElement>(hostSelector)) || element;
    return burstConfetti(host);
  }, [hostSelector]);
  return ref;
}
