import { useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { useMediaQuery } from "./FilmDialog";

/** Dispatched on window with `detail: boolean` when the demo dialog opens/closes. */
export const FILM_OPEN_EVENT = "dakoro:film-open";

export type CursorKind = "default" | "hover" | "play" | "label" | "native";

export interface CursorState {
  readonly kind: CursorKind;
  /** Text for the label pill when kind is "label". */
  readonly label: string | null;
}

/**
 * Pure hit-testing for the site cursor. Given the element under the pointer,
 * decide which cursor to show. "play" is owned by the hero's own pill, so
 * the site cursor hides there; "native" keeps the system cursor (text
 * fields); "label" shows a text pill from `data-cursor-label`.
 */
export function cursorStateForTarget(target: Element | null, filmOpen: boolean): CursorState {
  if (!target || filmOpen) {
    return { kind: "default", label: null };
  }
  if (target.closest(".hero-media")) {
    return { kind: "play", label: null };
  }
  if (target.closest('input, textarea, select, [contenteditable="true"], [data-cursor="native"]')) {
    return { kind: "native", label: null };
  }
  const labelled = target.closest("[data-cursor-label]");
  if (labelled) {
    return { kind: "label", label: labelled.getAttribute("data-cursor-label") };
  }
  if (target.closest('a, button, summary, [role="button"], [data-cursor="hover"]')) {
    return { kind: "hover", label: null };
  }
  return { kind: "default", label: null };
}

interface Pointer {
  x: number;
  y: number;
}

/**
 * Site-wide custom cursor: a small plum dot with a trailing ring. It grows
 * over links and buttons, shows a text pill on `[data-cursor-label]`
 * targets, and hides over the hero window (the hero's own Play demo pill
 * owns that region) and over text fields (system cursor wins there).
 *
 * Fine pointers only; hidden when the pointer leaves the window, while the
 * demo dialog is open, and under prefers-reduced-motion (system cursor).
 * The hit test re-runs on scroll and resize from the last pointer position,
 * so fast scrolling never leaves a stale cursor behind.
 */
export function SiteCursor() {
  const fine = useMediaQuery("(hover: hover) and (pointer: fine)");
  const reduced = useReducedMotion() ?? false;
  const [kind, setKind] = useState<CursorKind>("default");
  const [label, setLabel] = useState<string | null>(null);
  const [present, setPresent] = useState(false);
  const [filmOpen, setFilmOpen] = useState(false);

  const dotRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const last = useRef<Pointer>({ x: -100, y: -100 });
  const ring = useRef<Pointer>({ x: -100, y: -100 });
  const dirty = useRef(false);
  const state = useRef<CursorState>({ kind: "default", label: null });

  // The cursor is only ever hidden, never faked: the system cursor goes
  // away (html.has-site-cursor) exactly when the custom one renders.
  const shown = fine && !reduced && present && !filmOpen && kind !== "native" && kind !== "play";

  useEffect(() => {
    if (!fine || reduced) {
      return;
    }
    let frame = 0;
    let disposed = false;

    const hitTest = () => {
      const el = document.elementFromPoint(last.current.x, last.current.y);
      const next = cursorStateForTarget(el instanceof Element ? el : null, false);
      if (next.kind !== state.current.kind || next.label !== state.current.label) {
        state.current = next;
        setKind(next.kind);
        setLabel(next.label);
      }
    };

    const tick = () => {
      if (disposed) {
        return;
      }
      if (dirty.current) {
        dirty.current = false;
        hitTest();
      }
      // Dot follows 1:1; the ring trails behind.
      dotRef.current?.setAttribute(
        "style",
        `translate: calc(${last.current.x}px - 50%) calc(${last.current.y}px - 50%)`,
      );
      ring.current.x += (last.current.x - ring.current.x) * 0.2;
      ring.current.y += (last.current.y - ring.current.y) * 0.2;
      ringRef.current?.setAttribute(
        "style",
        `translate: calc(${ring.current.x}px - 50%) calc(${ring.current.y}px - 50%)`,
      );
      labelRef.current?.setAttribute(
        "style",
        `translate: calc(${last.current.x}px - 50%) calc(${last.current.y}px - 100% - 18px)`,
      );
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    const onMove = (event: PointerEvent) => {
      last.current = { x: event.clientX, y: event.clientY };
      ring.current = { ...last.current };
      dirty.current = true;
      setPresent(true);
    };
    // Scroll/resize re-resolve the target under the last pointer position.
    const onShift = () => {
      dirty.current = true;
    };
    const onLeave = () => {
      setPresent(false);
    };
    const onFilm = (event: Event) => {
      setFilmOpen((event as CustomEvent<boolean>).detail === true);
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("scroll", onShift, { passive: true });
    window.addEventListener("resize", onShift);
    document.documentElement.addEventListener("mouseleave", onLeave);
    window.addEventListener("blur", onLeave);
    window.addEventListener(FILM_OPEN_EVENT, onFilm);
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("scroll", onShift);
      window.removeEventListener("resize", onShift);
      document.documentElement.removeEventListener("mouseleave", onLeave);
      window.removeEventListener("blur", onLeave);
      window.removeEventListener(FILM_OPEN_EVENT, onFilm);
    };
  }, [fine, reduced]);

  useEffect(() => {
    document.documentElement.classList.toggle("has-site-cursor", shown);
    return () => {
      document.documentElement.classList.remove("has-site-cursor");
    };
  }, [shown]);

  if (!fine || reduced) {
    return null;
  }

  return (
    <div aria-hidden="true" className="site-cursor" data-kind={kind} data-visible={shown}>
      <div className="site-cursor-dot" ref={dotRef} />
      <div className="site-cursor-ring" ref={ringRef} />
      {kind === "label" && label ? (
        <div className="site-cursor-label" ref={labelRef}>
          {label}
        </div>
      ) : null}
    </div>
  );
}
