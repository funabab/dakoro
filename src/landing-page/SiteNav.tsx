import { Modal } from "@heroui/react";
import { ClientOnly } from "@tanstack/react-router";
import { motion, useReducedMotion } from "motion/react";
import {
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type Ref,
  useEffect,
  useRef,
  useState,
} from "react";
import lockupDark from "../assets/brand/logo-lockup-dark.svg";
import lockupLight from "../assets/brand/logo-lockup-light.svg";
import { useThemeState } from "../design-system/theme";
import { SECTION_ART } from "../landing/section-art";
import { STICKER_ART } from "../landing/sticker-art";
import { MoonIcon, SunIcon } from "./icons";
import { LandingCta } from "./LandingCta";

const NAV_LINKS = [
  { href: "#how", label: "How it works", preview: "how" },
  { href: "#privacy", label: "Privacy", preview: "privacy" },
  { href: "#faq", label: "FAQ", preview: "faq" },
] as const;

type PreviewKey = (typeof NAV_LINKS)[number]["preview"];

function Wordmark() {
  return (
    <a
      aria-label="Dakoro home"
      className="l-nav-chip l-nav-logo shrink-0 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-[var(--focus)]"
      href="/"
    >
      <img
        alt=""
        className="h-[26px] w-auto sm:h-[30px] dark:hidden"
        height={56}
        src={lockupLight}
        width={219}
      />
      <img
        alt=""
        className="hidden h-[26px] w-auto sm:h-[30px] dark:block"
        height={56}
        src={lockupDark}
        width={219}
      />
    </a>
  );
}

/** Light/dark switch in the menu overlay. Reads the theme on the client only. */
function ThemeSwitch() {
  const state = useThemeState();
  const dark = state?.resolvedTheme === "dark";
  const [spin, setSpin] = useState(false);
  return (
    <button
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      className="l-icon-button"
      data-spin={spin || undefined}
      disabled={!state}
      onClick={() => {
        state?.setTheme(dark ? "light" : "dark");
        setSpin((s) => !s);
      }}
      type="button"
    >
      {dark ? <SunIcon className="h-5 w-5" /> : <MoonIcon className="h-5 w-5" />}
    </button>
  );
}

function SafeThemeSwitch() {
  return (
    <ClientOnly
      fallback={
        <button aria-label="Switch theme" className="l-icon-button" disabled type="button">
          <MoonIcon className="h-5 w-5" />
        </button>
      }
    >
      <ThemeSwitch />
    </ClientOnly>
  );
}

/** Tiny magnetic pull toward the pointer (fine pointers, motion OK). */
function useMagnetic<T extends HTMLElement>(strength = 6) {
  const ref = useRef<T>(null);
  const reduced = useReducedMotion();
  return {
    ref,
    onPointerMove: (event: ReactPointerEvent) => {
      const el = ref.current;
      if (!el || reduced || event.pointerType !== "mouse") {
        return;
      }
      const r = el.getBoundingClientRect();
      const dx = event.clientX - (r.left + r.width / 2);
      const dy = event.clientY - (r.top + r.height / 2);
      const clampTo = (v: number) => Math.max(-strength, Math.min(strength, v / 6));
      el.style.translate = `${clampTo(dx)}px ${clampTo(dy)}px`;
    },
    onPointerLeave: () => {
      if (ref.current) {
        ref.current.style.translate = "0px 0px";
      }
    },
  };
}

/**
 * Crafted Menu/Close toggle: two crayon lines morph into an X while the
 * label rolls between Menu and Close. Magnetic pull + wipe hover match the
 * approved button treatment.
 */
function MenuToggle({
  open,
  expanded,
  onPress,
  buttonRef,
  label,
}: {
  open: boolean;
  expanded?: boolean;
  onPress: () => void;
  buttonRef?: Ref<HTMLButtonElement>;
  label: string;
}) {
  const mag = useMagnetic<HTMLButtonElement>(6);
  return (
    <button
      aria-expanded={expanded}
      aria-label={label}
      className="l-menu-btn"
      data-open={open || undefined}
      onClick={onPress}
      onPointerLeave={mag.onPointerLeave}
      onPointerMove={mag.onPointerMove}
      ref={(node) => {
        mag.ref.current = node;
        if (typeof buttonRef === "function") {
          buttonRef(node);
        } else if (buttonRef) {
          buttonRef.current = node;
        }
      }}
      type="button"
    >
      <span aria-hidden="true" className="menu-lines" data-open={open || undefined}>
        <span />
        <span />
      </span>
      <span aria-hidden="true" className="menu-roll">
        <span>{open ? "Close" : "Menu"}</span>
        <span>{open ? "Menu" : "Close"}</span>
      </span>
    </button>
  );
}

const PREVIEW_COPY: Record<PreviewKey, { title: string; body: string }> = {
  how: { title: "How a session goes", body: "Setup, work, check-in." },
  privacy: { title: "Private by design", body: "Screens never leave." },
  faq: { title: "Questions, answered", body: "Eri has thoughts." },
};

function PreviewArt({ active }: { active: PreviewKey }) {
  return (
    <div aria-hidden="true" className="nav-preview">
      <PreviewPicture art="how" label="Buddy watching over a session" shown={active === "how"} />
      <PreviewPicture art="privacy" label="Eri hugging a padlock" shown={active === "privacy"} />
      <img
        alt=""
        className={`nav-preview-img nav-preview-sticker ${active === "faq" ? "is-shown" : ""}`}
        height={STICKER_ART["eri-think"].height}
        loading="lazy"
        sizes="320px"
        src={STICKER_ART["eri-think"].src}
        srcSet={STICKER_ART["eri-think"].webpSrcset}
        width={STICKER_ART["eri-think"].width}
      />
      <div className="nav-preview-caption">
        <p className="font-display text-h3 font-extrabold">{PREVIEW_COPY[active].title}</p>
        <p className="text-body text-[var(--muted)]">{PREVIEW_COPY[active].body}</p>
      </div>
    </div>
  );
}

function PreviewPicture({
  art,
  label,
  shown,
}: {
  art: "how" | "privacy";
  label: string;
  shown: boolean;
}) {
  const entry = art === "how" ? SECTION_ART["step-2-work"] : SECTION_ART.privacy;
  return (
    <picture className={`nav-preview-img ${shown ? "is-shown" : ""}`}>
      <source sizes="30vw" srcSet={entry.avifSrcset} type="image/avif" />
      <source sizes="30vw" srcSet={entry.webpSrcset} type="image/webp" />
      <img
        alt={label}
        className="h-full w-full object-cover"
        decoding="async"
        height={entry.height}
        loading="lazy"
        src={entry.src}
        width={entry.width}
      />
    </picture>
  );
}

/** Full-screen menu (owner round 2, item 11f). */
function NavMenu({
  state,
  origin,
  current,
  onClose,
}: {
  state: "open" | "closing";
  origin: { x: number; y: number };
  current: string | null;
  onClose: () => void;
}) {
  const reduced = useReducedMotion();
  const [hovered, setHovered] = useState<PreviewKey>("how");
  const eri = STICKER_ART["eri-wave"];
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  const go = (event: ReactMouseEvent, href: string) => {
    event.preventDefault();
    onClose();
    window.setTimeout(
      () => {
        document.querySelector(href)?.scrollIntoView();
        window.location.hash = href;
      },
      reduced ? 0 : 250,
    );
  };

  return (
    <Modal.Backdrop
      className="nav-menu-overlay"
      data-state={state}
      isDismissable
      isOpen
      onOpenChange={(v) => {
        if (!v) {
          onClose();
        }
      }}
    >
      <Modal.Container className="nav-menu-wrap" placement="center">
        <Modal.Dialog
          aria-label="Menu"
          className="nav-menu-panel paper-grain"
          data-state={state}
          style={{
            ["--menu-x" as string]: `${origin.x}px`,
            ["--menu-y" as string]: `${origin.y}px`,
          }}
        >
          <div className="nav-menu-top">
            <MenuToggle buttonRef={closeRef} label="Close menu" onPress={onClose} open />
          </div>
          <div className="nav-menu-grid">
            <div className="nav-menu-links">
              <p className="t-eyebrow">Where to?</p>
              <nav aria-label="Site sections">
                <ul className="grid">
                  {NAV_LINKS.map(({ href, label, preview }, i) => (
                    <motion.li
                      animate={state === "open" ? { opacity: 1, x: 0 } : { opacity: 0, x: -24 }}
                      initial={false}
                      key={label}
                      transition={{
                        delay: reduced ? 0 : 0.15 + i * 0.07,
                        type: "spring",
                        stiffness: 380,
                        damping: 30,
                      }}
                    >
                      <a
                        aria-current={current === href ? "true" : undefined}
                        className="nav-menu-link"
                        data-current={current === href || undefined}
                        href={href}
                        onClick={(event) => {
                          go(event, href);
                        }}
                        onFocus={() => {
                          setHovered(preview);
                        }}
                        onPointerEnter={() => {
                          setHovered(preview);
                        }}
                      >
                        <span aria-hidden="true" className="nav-menu-dot" />
                        {label}
                      </a>
                    </motion.li>
                  ))}
                </ul>
              </nav>
            </div>
            <div className="nav-menu-side">
              <PreviewArt active={hovered} />
            </div>
          </div>
          <div className="nav-menu-strip">
            <span className="flex items-center gap-3">
              <SafeThemeSwitch />
              <span className="text-small text-[var(--muted)]">Light or dark</span>
            </span>
            <LandingCta />
            <span className="nav-menu-links-row">
              <a href="https://github.com/funabab/dakoro">Source code</a>
            </span>
            <img
              alt=""
              className="eri-bob h-16 w-16 -rotate-6"
              height={eri.height}
              loading="lazy"
              sizes="64px"
              src={eri.src}
              width={eri.width}
            />
          </div>
          <div className="nav-menu-artstrip" aria-hidden="true">
            {(["step-2-work", "privacy"] as const).map((id) => (
              <img
                alt=""
                className="deco-frame h-20 w-20 object-cover"
                height={SECTION_ART[id].height}
                key={id}
                loading="lazy"
                src={SECTION_ART[id].src}
                width={SECTION_ART[id].width}
              />
            ))}
            <img
              alt=""
              className="h-20 w-20 object-contain"
              height={STICKER_ART["eri-think"].height}
              loading="lazy"
              src={STICKER_ART["eri-think"].src}
              width={STICKER_ART["eri-think"].width}
            />
          </div>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}

/** Raised once the page scrolls; hidden while scrolling down, shown on the way up. */
function useNavState() {
  const [raised, setRaised] = useState(false);
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const y = window.scrollY;
        setRaised(y > 24);
        if (Math.abs(y - last) > 6) {
          setHidden(y > last && y > 240);
          last = y;
        }
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);
  return { raised, hidden };
}

/** Current section for the aria-current mark. */
function useCurrentSection(): string | null {
  const [current, setCurrent] = useState<string | null>(null);
  useEffect(() => {
    const sections = ["#how", "#privacy", "#faq"]
      .map((id) => document.querySelector(id))
      .filter((el): el is Element => el !== null);
    if (sections.length === 0) {
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setCurrent(`#${entry.target.id}`);
          }
        }
      },
      { rootMargin: "-40% 0px -55% 0px" },
    );
    for (const section of sections) {
      io.observe(section);
    }
    return () => {
      io.disconnect();
    };
  }, []);
  return current;
}

export function SiteNav() {
  const { raised, hidden } = useNavState();
  const current = useCurrentSection();
  const reduced = useReducedMotion();
  const [menuState, setMenuState] = useState<"closed" | "open" | "closing">("closed");
  const [origin, setOrigin] = useState({ x: 0, y: 0 });
  const menuBtnRef = useRef<HTMLButtonElement>(null);

  const openMenu = () => {
    const r = menuBtnRef.current?.getBoundingClientRect();
    if (r) {
      setOrigin({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
    }
    setMenuState("open");
  };

  const closeMenu = () => {
    const done = () => {
      setMenuState("closed");
      menuBtnRef.current?.focus({ preventScroll: true });
    };
    if (reduced) {
      done();
      return;
    }
    setMenuState("closing");
    window.setTimeout(done, 320);
  };

  return (
    <>
      <header className="l-nav" data-hidden={hidden} data-raised={raised}>
        <Wordmark />
        <div className="l-nav-chip l-nav-controls">
          <MenuToggle
            buttonRef={menuBtnRef}
            expanded={menuState !== "closed"}
            label="Open menu"
            onPress={openMenu}
            open={false}
          />
          <LandingCta />
        </div>
      </header>
      {menuState !== "closed" ? (
        <NavMenu
          current={current}
          onClose={closeMenu}
          origin={origin}
          state={menuState === "closing" ? "closing" : "open"}
        />
      ) : null}
    </>
  );
}
