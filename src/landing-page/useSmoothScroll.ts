import Lenis from "lenis";
import { useEffect } from "react";

/**
 * Buttery wheel scrolling for the landing pages (Lenis, small and widely
 * used). Mounted only under prefers-reduced-motion: no-preference; when the
 * OS asks for reduced motion the hook destroys Lenis and the page uses
 * native scrolling. Pinned sections, sticky stages, anchor links and
 * keyboard scrolling all keep working because Lenis drives the native
 * scroll position.
 */
export function useSmoothScroll() {
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: no-preference)");
    let lenis: Lenis | null = null;
    const start = () => {
      if (lenis || !mq.matches) {
        return;
      }
      lenis = new Lenis({ autoRaf: true, anchors: true, lerp: 0.12 });
    };
    const stop = () => {
      lenis?.destroy();
      lenis = null;
    };
    const onChange = () => {
      if (mq.matches) {
        start();
      } else {
        stop();
      }
    };
    start();
    mq.addEventListener("change", onChange);
    return () => {
      mq.removeEventListener("change", onChange);
      stop();
    };
  }, []);
}
