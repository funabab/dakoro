import { useEffect, useRef, useState } from "react";
import { HERO_ART, type HeroArtId } from "../landing/hero-art";
import {
  FilmDialog,
  useFilmDialog,
  useHeroFrame,
  usePausedWhileOpen,
  usePrefersReducedMotion,
} from "./FilmDialog";

const HERO_ORDER: readonly HeroArtId[] = [
  "hero-1-desk-night",
  "hero-2-cooking",
  "hero-3-homework",
  "hero-4-stretch",
  "hero-5-cheer",
];

const FRAME_MS = 4000;

function HeroFrame({ id, active, eager }: { id: HeroArtId; active: boolean; eager: boolean }) {
  const entry = HERO_ART[id];
  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 transition-opacity duration-1000"
      style={{ opacity: active ? 1 : 0 }}
    >
      <div className={active ? "landing-hero-frame h-full w-full" : "h-full w-full"}>
        <picture>
          <source sizes="100vw" srcSet={entry.avifSrcset} type="image/avif" />
          <source sizes="100vw" srcSet={entry.webpSrcset} type="image/webp" />
          <img
            alt=""
            className="h-full w-full object-cover"
            decoding="async"
            fetchPriority={eager ? "high" : "auto"}
            height={entry.height}
            loading={eager ? "eager" : "lazy"}
            src={entry.src}
            width={entry.width}
          />
        </picture>
      </div>
    </div>
  );
}

function PlayPill({ x, y, visible }: { x: number; y: number; visible: boolean }) {
  if (!visible) {
    return null;
  }
  return (
    <span
      aria-hidden="true"
      className="rounded-control-pill pointer-events-none fixed top-1/2 left-1/2 z-50 inline-flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 bg-[var(--accent)] px-4 py-2 font-bold whitespace-nowrap text-[var(--accent-foreground)] shadow-[3px_3px_0_var(--print-ink)]"
      style={{ transform: `translate(${x}px, ${y}px) translate(-50%, -50%)` }}
    >
      <svg aria-hidden="true" className="h-4 w-4" fill="currentColor" viewBox="0 0 16 16">
        <path d="M4 2.5v11l9-5.5z" />
      </svg>
      Play film
    </span>
  );
}

/**
 * Full-screen painted montage (koto.com pattern) as one real button.
 * Headline + subline sit bottom-left over a legibility gradient; a
 * "Play film" pill follows fine pointers 1:1. Reduced motion: one still.
 */
export function Hero() {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialog = useFilmDialog(triggerRef);
  const pausedRef = usePausedWhileOpen(dialog.isOpen);
  const index = useHeroFrame(HERO_ORDER.length, FRAME_MS, pausedRef);
  const prefersReduced = usePrefersReducedMotion();
  const [pill, setPill] = useState<{ x: number; y: number; inside: boolean }>({
    x: 0,
    y: 0,
    inside: false,
  });
  const [finePointer, setFinePointer] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(hover: hover) and (pointer: fine)");
    setFinePointer(query.matches);
    const onChange = (event: MediaQueryListEvent) => {
      setFinePointer(event.matches);
    };
    query.addEventListener("change", onChange);
    return () => {
      query.removeEventListener("change", onChange);
    };
  }, []);

  const showPill = finePointer && pill.inside && !dialog.isOpen;

  return (
    <section aria-label="Dakoro film preview" className="relative">
      <button
        aria-label="Play the Dakoro film"
        className="landing-hero-play group relative block h-[100svh] min-h-[36rem] w-full overflow-hidden text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--focus)]"
        onClick={() => {
          dialog.open();
        }}
        onPointerEnter={() => {
          setPill((p) => ({ ...p, inside: true }));
        }}
        onPointerLeave={() => {
          setPill((p) => ({ ...p, inside: false }));
        }}
        onPointerMove={(event) => {
          setPill({ x: event.clientX, y: event.clientY, inside: true });
        }}
        ref={triggerRef}
        type="button"
      >
        {HERO_ORDER.map((id, i) => (
          <HeroFrame
            active={prefersReduced ? i === 0 : i === index}
            eager={i === 0}
            id={id}
            key={id}
          />
        ))}
        <span aria-hidden="true" className="landing-hero-scrim absolute inset-0" />
        <span className="absolute inset-x-0 bottom-0 pb-14 sm:pb-20">
          <span className="mx-auto block w-full max-w-7xl px-5 sm:px-10">
            <span className="block max-w-2xl">
              <span className="font-display text-display-l block font-extrabold text-white">
                Your quiet work buddy.
              </span>
              <span className="text-body-l mt-4 block max-w-xl text-white/90">
                Tell Buddy what you&apos;re doing and for how long. It keeps you company, notices
                when you drift, and checks in at the end.{" "}
                <span className="font-hand text-h3 text-peel-fill align-baseline">
                  your screen never leaves your laptop
                </span>
              </span>
            </span>
          </span>
        </span>
        {/* Touch affordance: no cursor to follow on coarse pointers. */}
        <span
          aria-hidden="true"
          className="rounded-control-pill absolute right-5 bottom-5 hidden items-center gap-2 bg-white/15 px-4 py-2 font-bold text-white backdrop-blur-md [@media(hover:none)]:inline-flex"
        >
          <svg aria-hidden="true" className="h-4 w-4" fill="currentColor" viewBox="0 0 16 16">
            <path d="M4 2.5v11l9-5.5z" />
          </svg>
          Play film
        </span>
      </button>
      <PlayPill visible={showPill} x={pill.x} y={pill.y} />
      <FilmDialog dialog={dialog} />
    </section>
  );
}
