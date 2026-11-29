import Lenis from "lenis";
import { useEffect } from "react";
import { NAV_SCROLL_LOCK_EVENT } from "./nav-scroll";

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
    let navLocked = false;
    const start = () => {
      if (lenis || !mq.matches) {
        return;
      }
      lenis = new Lenis({ autoRaf: true, anchors: true, lerp: 0.12 });
      if (navLocked) lenis.stop();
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
    const onNavLock = (event: Event) => {
      navLocked = event instanceof CustomEvent && event.detail === true;
      if (navLocked) lenis?.stop();
      else lenis?.start();
    };
    start();
    window.addEventListener(NAV_SCROLL_LOCK_EVENT, onNavLock);
    mq.addEventListener("change", onChange);
    return () => {
      mq.removeEventListener("change", onChange);
      window.removeEventListener(NAV_SCROLL_LOCK_EVENT, onNavLock);
      stop();
    };
  }, []);
}
