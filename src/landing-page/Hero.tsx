import {
  type MotionValue,
  motion,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useTransform,
} from "motion/react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { HERO_ART, type HeroArtId } from "../landing/hero-art";
import { FilmDialog, useFilmDialog, useHeroFrame, useMediaQuery } from "./FilmDialog";
import { PlayIcon } from "./icons";

const HERO_ORDER: readonly HeroArtId[] = [
  "hero-1-desk-night",
  "hero-2-cooking",
  "hero-3-homework",
  "hero-4-stretch",
  "hero-5-cheer",
];

const FRAME_MS = 4000;

/** The window's resting box inside the sticky stage, in px. */
interface WindowRect {
  readonly top: number;
  readonly left: number;
  readonly right: number;
  readonly bottom: number;
  readonly radius: number;
}

const NO_RECT: WindowRect = { top: 0, left: 0, right: 0, bottom: 0, radius: 0 };

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

function clamp01(v: number) {
  return Math.min(1, Math.max(0, v));
}

function easeInOut(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

/** Growth of the window, 0 (in the headline) → 1 (full bleed). */
function growOf(p: number) {
  return easeInOut(clamp01((p - 0.04) / 0.5));
}

function HeroFrame({ id, active, eager }: { id: HeroArtId; active: boolean; eager: boolean }) {
  const entry = HERO_ART[id];
  return (
    <span aria-hidden="true" className="hero-frame" data-active={active}>
      <picture>
        <source sizes="100vw" srcSet={entry.avifSrcset} type="image/avif" />
        <source sizes="100vw" srcSet={entry.webpSrcset} type="image/webp" />
        <img
          alt=""
          decoding="async"
          fetchPriority={eager ? "high" : "auto"}
          height={entry.height}
          loading={eager ? "eager" : "lazy"}
          src={entry.src}
          width={entry.width}
        />
      </picture>
    </span>
  );
}

/** The prerendered window: the first painting, cropped into the slot so the
 *  art is painted (and counts for LCP) before hydration. Hidden once the
 *  measured media layer takes over at the same box. */
function SlotArt() {
  const entry = HERO_ART["hero-1-desk-night"];
  return (
    <picture className="hero-slot-art">
      <source sizes="100vw" srcSet={entry.avifSrcset} type="image/avif" />
      <source sizes="100vw" srcSet={entry.webpSrcset} type="image/webp" />
      <img
        alt=""
        decoding="async"
        fetchPriority="high"
        height={entry.height}
        loading="eager"
        src={entry.src}
        width={entry.width}
      />
    </picture>
  );
}

function Word({
  children,
  x,
  y,
  opacity,
}: {
  children: string;
  x?: MotionValue<string>;
  y?: MotionValue<string>;
  opacity: MotionValue<number>;
}) {
  return (
    <motion.span className="hero-word" style={{ x, y, opacity }}>
      {children}
    </motion.span>
  );
}

/**
 * The hero: "Your quiet [window] work buddy." The painted montage plays in a
 * window set into the headline. On scroll the section pins, the words part,
 * and the window's clip grows to full bleed, then the page releases.
 *
 * The window is ONE real button ("Play the Dakoro demo"). On fine pointers a
 * "Play demo" pill replaces the cursor over it, centred exactly on the
 * pointer; a static chip in the window's corner is always visible for touch
 * and keyboard. Reduced motion: no pin, no growth, a still painting.
 */
export function Hero() {
  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const desktopSlotRef = useRef<HTMLSpanElement>(null);
  const phoneSlotRef = useRef<HTMLSpanElement>(null);
  const mediaRef = useRef<HTMLButtonElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);

  const dialog = useFilmDialog(mediaRef);
  const reduced = useReducedMotion() ?? false;
  const finePointer = useMediaQuery("(hover: hover) and (pointer: fine)");
  const [measured, setMeasured] = useState(false);
  const [pointerInside, setPointerInside] = useState(false);
  const [onScreen, setOnScreen] = useState(true);
  const index = useHeroFrame(HERO_ORDER.length, FRAME_MS, dialog.isOpen || !onScreen);
  // Last pointer position, so scroll/resize can re-resolve the target under
  // it: a fast scroll must never leave a stale pill behind.
  const lastPointer = useRef({ x: 0, y: 0 });
  const insideRef = useRef(false);

  const rect = useMotionValue<WindowRect>(NO_RECT);
  const stageSize = useMotionValue({ w: 0, h: 0 });
  const { scrollYProgress } = useScroll({ target: sectionRef, offset: ["start start", "end end"] });

  const measure = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) {
      return;
    }
    // Whichever slot is laid out at this width (desktop inline or phone block).
    const slot = [desktopSlotRef.current, phoneSlotRef.current].find(
      (el) => el && el.getClientRects().length > 0,
    );
    if (!slot) {
      return;
    }
    const s = stage.getBoundingClientRect();
    const r = slot.getBoundingClientRect();
    stageSize.set({ w: s.width, h: s.height });
    rect.set({
      top: r.top - s.top,
      left: r.left - s.left,
      right: s.right - r.right,
      bottom: s.bottom - r.bottom,
      radius: Number.parseFloat(getComputedStyle(slot).borderTopLeftRadius) || 16,
    });
    setMeasured(true);
  }, [rect, stageSize]);

  useIsoLayoutEffect(() => {
    measure();
    const observer = new ResizeObserver(measure);
    if (stageRef.current) {
      observer.observe(stageRef.current);
    }
    void document.fonts?.ready.then(measure);
    return () => {
      observer.disconnect();
    };
  }, [measure]);

  // Pause the montage when the hero is off screen.
  useEffect(() => {
    const el = sectionRef.current;
    if (!el) {
      return;
    }
    const io = new IntersectionObserver(([entry]) => {
      setOnScreen(entry?.isIntersecting ?? true);
    });
    io.observe(el);
    return () => {
      io.disconnect();
    };
  }, []);

  // 1:1 with the pointer, centred on the hotspot: no offset, no easing.
  const positionPill = useCallback((x: number, y: number) => {
    const pill = pillRef.current;
    if (pill) {
      pill.style.translate = `calc(${x}px - 50%) calc(${y}px - 50%)`;
    }
  }, []);

  // Re-resolve the hover target after scroll/resize from the last pointer
  // position: the window grows and shrinks under a stationary pointer, so a
  // scroll can move the pointer into the play region (show, centred on it)
  // or fling it outside (hide — never a stale pill after a fast scroll).
  useEffect(() => {
    let frame = 0;
    const recheck = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (dialog.isOpen) {
          return;
        }
        const { x, y } = lastPointer.current;
        const el = document.elementFromPoint(x, y);
        const over = el instanceof Element && !!el.closest(".hero-media");
        if (over && !insideRef.current) {
          positionPill(x, y);
          insideRef.current = true;
          setPointerInside(true);
        } else if (!over && insideRef.current) {
          insideRef.current = false;
          setPointerInside(false);
        }
      });
    };
    window.addEventListener("scroll", recheck, { passive: true });
    window.addEventListener("resize", recheck);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", recheck);
      window.removeEventListener("resize", recheck);
    };
  }, [dialog.isOpen, positionPill]);

  const grow = useTransform(scrollYProgress, (p) => (reduced ? 0 : growOf(p)));
  // Function-form transforms track every motion value they read.
  const clipPath = useTransform(() => {
    const k = 1 - grow.get();
    const w = rect.get();
    return `inset(${w.top * k}px ${w.right * k}px ${w.bottom * k}px ${w.left * k}px round ${
      w.radius * k
    }px)`;
  });
  // At rest the whole painting is framed inside the window (scaled down and
  // centred on it); it eases back to full bleed as the window grows.
  const frameX = useTransform(() => {
    const w = rect.get();
    const { w: sw } = stageSize.get();
    const centre = w.left + (sw - w.left - w.right) / 2;
    return (centre - sw / 2) * (1 - grow.get());
  });
  const frameY = useTransform(() => {
    const w = rect.get();
    const { h: sh } = stageSize.get();
    const centre = w.top + (sh - w.top - w.bottom) / 2;
    return (centre - sh / 2) * (1 - grow.get());
  });
  const frameScale = useTransform(() => {
    const w = rect.get();
    const { w: sw, h: sh } = stageSize.get();
    if (!sw || !sh) {
      return 1;
    }
    // Cover the window with a little room to drift.
    const rest = Math.max((sw - w.left - w.right) / sw, (sh - w.top - w.bottom) / sh) * 1.15;
    return rest + (1 - rest) * grow.get();
  });
  const chipX = useTransform(() => rect.get().left * (1 - grow.get()));
  const chipY = useTransform(() => -rect.get().bottom * (1 - grow.get()));

  // Words part as the window grows; text fades before the window fills the screen.
  const part = useTransform(scrollYProgress, (p) => (reduced ? 0 : easeInOut(clamp01(p / 0.5))));
  const textOpacity = useTransform(scrollYProgress, (p) =>
    reduced ? 1 : 1 - clamp01((p - 0.06) / 0.2),
  );
  const subOpacity = useTransform(scrollYProgress, (p) => (reduced ? 1 : 1 - clamp01(p / 0.08)));
  const leftX = useTransform(part, (v) => `${-v * 34}vw`);
  const rightX = useTransform(part, (v) => `${v * 34}vw`);
  const downY = useTransform(part, (v) => `${v * 40}vh`);
  const upY = useTransform(part, (v) => `${-v * 30}vh`);
  // A soft scrim arrives once the painting is big, so the chip stays legible.
  const scrimOpacity = useTransform(grow, [0.6, 1], [0, 1]);

  const setInside = (v: boolean) => {
    insideRef.current = v;
    setPointerInside(v);
  };

  const movePill = (event: React.PointerEvent) => {
    lastPointer.current = { x: event.clientX, y: event.clientY };
    positionPill(event.clientX, event.clientY);
    // Self-heal a missed pointerenter (first input into an unfocused
    // window can arrive as a bare pointermove): a move over the play
    // region can only come from inside it, clip-path clips hit-testing.
    if (
      !insideRef.current &&
      event.target instanceof Element &&
      event.target.closest(".hero-media")
    ) {
      setInside(true);
    }
  };

  const showPill = finePointer && pointerInside && !dialog.isOpen && !reduced;

  return (
    <section
      aria-label="Introduction"
      className="hero"
      data-measured={measured}
      data-pointer-inside={showPill}
      ref={sectionRef}
    >
      <div className="hero-stage l-gridlines" ref={stageRef}>
        <motion.button
          aria-label="Play the Dakoro demo"
          className="hero-media"
          data-measured={measured}
          onClick={() => {
            dialog.open();
          }}
          onPointerEnter={(event) => {
            movePill(event);
            setInside(true);
          }}
          onPointerLeave={() => {
            setInside(false);
          }}
          onPointerMove={movePill}
          ref={mediaRef}
          style={{ clipPath }}
          type="button"
        >
          <motion.span
            aria-hidden="true"
            className="absolute inset-0 block"
            style={{ x: frameX, y: frameY, scale: frameScale }}
          >
            {HERO_ORDER.map((id, i) => (
              <HeroFrame active={i === index} eager={i === 0} id={id} key={id} />
            ))}
          </motion.span>
          <motion.span
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent"
            style={{ opacity: scrimOpacity }}
          />
          <motion.span aria-hidden="true" className="hero-chip" style={{ x: chipX, y: chipY }}>
            <PlayIcon className="h-4 w-4" />
            Play demo
          </motion.span>
        </motion.button>

        <div className="l-container pointer-events-none relative z-[2] flex h-full flex-col justify-center pt-[calc(var(--l-nav-h)+24px)] pb-10 md:justify-end md:pb-[clamp(40px,7vh,88px)]">
          <h1 className="t-hero hero-title">
            <span className="sr-only">Your quiet work buddy.</span>
            {/* Desktop and tablet: "Your [window] quiet / work buddy." */}
            <span aria-hidden="true" className="hidden md:block">
              <span className="block whitespace-nowrap">
                <Word opacity={textOpacity} x={leftX}>
                  Your
                </Word>
                <span className="hero-window-slot" ref={desktopSlotRef} style={slotPlaceholder}>
                  <SlotArt />
                </span>
                <Word opacity={textOpacity} x={rightX}>
                  quiet
                </Word>
              </span>
              <span className="block whitespace-nowrap">
                <Word opacity={textOpacity} y={downY}>
                  work buddy.
                </Word>
              </span>
            </span>
            {/* Phones: "Your quiet / [window] / work buddy." */}
            <span aria-hidden="true" className="block md:hidden">
              <Word opacity={textOpacity} y={upY}>
                Your quiet
              </Word>
              <span
                className="hero-window-slot hero-window-slot--phone"
                ref={phoneSlotRef}
                style={slotPlaceholder}
              >
                <SlotArt />
              </span>
              <Word opacity={textOpacity} y={downY}>
                work buddy.
              </Word>
            </span>
          </h1>

          <motion.div
            className="l-grid pointer-events-none mt-6 items-end md:mt-8"
            style={{ opacity: subOpacity }}
          >
            <p className="t-lede col-span-12 max-w-[34ch] text-pretty md:col-span-5 md:col-start-8">
              Tell Buddy what you&apos;re doing and for how long. It keeps you company, notices when
              you drift, and checks in at the end.
            </p>
            <p className="t-scribble col-span-12 mt-4 -rotate-[5deg] md:col-span-6 md:col-start-1 md:row-start-1 md:mt-0">
              your screen never leaves your laptop
            </p>
          </motion.div>
        </div>
      </div>

      <span aria-hidden="true" className="play-pill" data-visible={showPill} ref={pillRef}>
        <span className="play-pill-inner">
          <PlayIcon className="h-4 w-4" />
          Play demo
        </span>
      </span>
      <FilmDialog dialog={dialog} />
    </section>
  );
}

/** Before hydration the window shows the first painting's blurred placeholder. */
const slotPlaceholder = {
  ["--slot-art" as string]: `url("${HERO_ART["hero-1-desk-night"].placeholder}")`,
};
