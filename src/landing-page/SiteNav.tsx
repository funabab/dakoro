import { Modal } from "@heroui/react";
import {
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
  type Ref,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import lockupDark from "../assets/brand/logo-lockup-dark.svg";
import lockupLight from "../assets/brand/logo-lockup-light.svg";
import { useThemeState } from "../design-system/theme";
import { SECTION_ART } from "../landing/section-art";
import { STICKER_ART } from "../landing/sticker-art";
import { ArrowIcon, MoonIcon, SunIcon } from "./icons";
import { LandingCta } from "./LandingCta";
import { getNavScroll, INITIAL_NAV_SCROLL, NAV_SCROLL_LOCK_EVENT } from "./nav-scroll";

const MENU_ID = "dakoro-site-menu";
const HACKATHON_URL = "#";
const NAV_LINKS = [
  { href: "#how", label: "How it works", caption: "A work session", art: "step-2-work" },
  { href: "#privacy", label: "Privacy", caption: "Nobody else does", art: "privacy" },
  { href: "#faq", label: "FAQ", caption: "Questions, answered", art: "eri-think" },
] as const;

type SectionHref = (typeof NAV_LINKS)[number]["href"];

function Wordmark({ decorative = false }: { decorative?: boolean }) {
  // Theme is chosen by the root class, independent of the OS theme.
  const marks = (
    <>
      <img alt="" className="nav-mark-light" height={56} src={lockupLight} width={219} />
      <img alt="" className="nav-mark-dark" height={56} src={lockupDark} width={219} />
    </>
  );
  return decorative ? (
    <span aria-hidden="true" className="nav-wordmark">
      {marks}
    </span>
  ) : (
    <a aria-label="Dakoro home" className="nav-wordmark" href="/">
      {marks}
    </a>
  );
}

function ThemeSwitch() {
  const state = useThemeState();
  const dark = state?.resolvedTheme === "dark";
  return (
    <button
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      className="nav-theme"
      disabled={!state}
      onClick={() => state?.setTheme(dark ? "light" : "dark")}
      type="button"
    >
      {dark ? <SunIcon className="size-5" /> : <MoonIcon className="size-5" />}
      <span>{dark ? "Light mode" : "Dark mode"}</span>
    </button>
  );
}

function moveMenuFace(event: PointerEvent<HTMLButtonElement>) {
  if (
    event.pointerType !== "mouse" ||
    !window.matchMedia(
      "(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)",
    ).matches
  ) {
    return;
  }
  const button = event.currentTarget;
  const rect = button.getBoundingClientRect();
  const x = (event.clientX - rect.left) / rect.width - 0.5;
  const y = (event.clientY - rect.top) / rect.height - 0.5;
  button.style.setProperty("--menu-pull-x", `${x * 10}px`);
  button.style.setProperty("--menu-pull-y", `${y * 8}px`);
}

function resetMenuFace(event: PointerEvent<HTMLButtonElement>) {
  event.currentTarget.style.removeProperty("--menu-pull-x");
  event.currentTarget.style.removeProperty("--menu-pull-y");
}

function MenuToggle({
  expanded,
  onPress,
  buttonRef,
}: {
  expanded?: boolean;
  onPress: (event: MouseEvent<HTMLButtonElement>) => void;
  buttonRef?: Ref<HTMLButtonElement>;
}) {
  const close = expanded === undefined;
  return (
    <button
      aria-controls={close ? undefined : MENU_ID}
      aria-expanded={expanded}
      aria-haspopup={close ? undefined : "dialog"}
      aria-label={close ? "Close menu" : "Open menu"}
      className="nav-toggle"
      data-close={close || undefined}
      onClick={onPress}
      onPointerCancel={resetMenuFace}
      onPointerLeave={resetMenuFace}
      onPointerMove={moveMenuFace}
      ref={buttonRef}
      type="button"
    >
      <span aria-hidden="true" className="nav-toggle-face">
        <svg
          aria-hidden="true"
          className="nav-toggle-lines"
          fill="none"
          viewBox="0 0 24 24"
          width="24"
          height="24"
        >
          <path d="M2.5 12.4c5.4-1 11.7-.4 18.8-.7" />
          <path d="M3.3 11.7c5.1.6 10.8.4 16.9-.3" />
        </svg>
        <span className="nav-toggle-roll">
          <span>Menu</span>
          <span>Close</span>
        </span>
      </span>
    </button>
  );
}

function PreviewArt({ active }: { active: SectionHref }) {
  const sticker = STICKER_ART["eri-think"];
  return (
    <figure aria-hidden="true" className="nav-art" data-preview={active}>
      <div className="nav-art-stack">
        {NAV_LINKS.map(({ art, href }) => {
          const className = "nav-art-panel";
          if (art === "eri-think") {
            return (
              <div className={className} data-active={href === active} key={href}>
                <img
                  className="nav-art-eri"
                  alt=""
                  decoding="async"
                  height={sticker.height}
                  sizes="(max-width: 767px) 96px, 260px"
                  src={sticker.src}
                  srcSet={sticker.webpSrcset}
                  width={sticker.width}
                />
              </div>
            );
          }
          const painting = SECTION_ART[art];
          const sizes = "(max-width: 767px) 33vw, (max-width: 1440px) 34vw, 490px";
          return (
            <picture className={className} data-active={href === active} key={href}>
              <source sizes={sizes} srcSet={painting.avifSrcset} type="image/avif" />
              <source sizes={sizes} srcSet={painting.webpSrcset} type="image/webp" />
              <img
                alt=""
                decoding="async"
                height={painting.height}
                src={painting.src}
                width={painting.width}
              />
            </picture>
          );
        })}
      </div>
      <figcaption className="nav-art-caption">
        {NAV_LINKS.map(({ caption, href }) => (
          <span data-active={href === active} key={href}>
            {caption}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

function NavMenu({
  current,
  dialogRef,
  onJump,
}: {
  current: SectionHref | null;
  dialogRef: Ref<HTMLDivElement>;
  onJump: (href: SectionHref) => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const [preview, setPreview] = useState<SectionHref | null>(null);
  const eri = STICKER_ART["eri-wave"];

  useEffect(() => {
    window.dispatchEvent(new CustomEvent(NAV_SCROLL_LOCK_EVENT, { detail: true }));
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      window.dispatchEvent(new CustomEvent(NAV_SCROLL_LOCK_EVENT, { detail: false }));
    };
  }, []);

  return (
    <Modal.Container className="nav-menu-wrap" placement="center" size="full">
      <Modal.Dialog
        aria-label="Menu"
        className="nav-menu-panel paper-grain"
        data-lenis-prevent
        id={MENU_ID}
      >
        {({ close }) => (
          <div className="nav-menu-layout" ref={dialogRef}>
            <div className="nav-menu-brand">
              <Wordmark decorative />
            </div>
            <div className="nav-menu-close">
              <MenuToggle buttonRef={closeRef} onPress={close} />
            </div>
            <nav aria-label="Site sections" className="nav-menu-links">
              <ul>
                {NAV_LINKS.map(({ href, label }) => (
                  <li key={href}>
                    <a
                      aria-current={current === href ? "location" : undefined}
                      className="nav-menu-link"
                      href={`/${href}`}
                      onClick={(event) => {
                        if (
                          window.location.pathname !== "/" ||
                          event.ctrlKey ||
                          event.metaKey ||
                          event.shiftKey ||
                          event.altKey
                        )
                          return;
                        event.preventDefault();
                        onJump(href);
                        close();
                      }}
                      onFocus={() => setPreview(href)}
                      onPointerEnter={(event) => {
                        if (event.pointerType === "mouse") setPreview(href);
                      }}
                    >
                      <span className="nav-menu-type">
                        {label}
                        <svg
                          aria-hidden="true"
                          className="nav-menu-pencil"
                          viewBox="0 0 240 12"
                          preserveAspectRatio="none"
                        >
                          <path d="M2 9C40 3 73 4 104 6s67 1 134-3M39 10c37-3 62-2 94-1" />
                        </svg>
                      </span>
                      <span aria-hidden="true" className="nav-menu-arrow">
                        <ArrowIcon />
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
            <PreviewArt active={preview ?? current ?? "#how"} />
            <div className="nav-menu-foot">
              <ThemeSwitch />
              <div className="nav-menu-external">
                <a href="https://github.com/funabab/dakoro">GitHub</a>
                <a
                  aria-disabled="true"
                  href={HACKATHON_URL}
                  onClick={(event) => event.preventDefault()}
                >
                  Hackathon
                </a>
              </div>
              <img
                alt=""
                className="nav-menu-eri"
                decoding="async"
                height={eri.height}
                sizes="80px"
                src={eri.src}
                srcSet={eri.webpSrcset}
                width={eri.width}
              />
              <div className="nav-menu-cta">
                <LandingCta />
              </div>
            </div>
          </div>
        )}
      </Modal.Dialog>
    </Modal.Container>
  );
}

function useNavScroll() {
  const [state, setState] = useState(INITIAL_NAV_SCROLL);
  useEffect(() => {
    let last = { ...INITIAL_NAV_SCROLL, anchor: Math.max(0, window.scrollY) };
    let frame = 0;
    const update = () => {
      frame = 0;
      const next = getNavScroll(last, window.scrollY);
      if (next.hidden !== last.hidden || next.raised !== last.raised) setState(next);
      last = next;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
    };
  }, []);
  return state;
}

function getCurrentSection(): SectionHref | null {
  const marker = window.innerHeight * 0.37;
  return (
    NAV_LINKS.find(({ href }) => {
      const section = document.getElementById(href.slice(1));
      const rect = section?.getBoundingClientRect();
      return rect && rect.top <= marker && rect.bottom > marker;
    })?.href ?? null
  );
}

function jumpToSection(href: SectionHref) {
  const target = document.getElementById(href.slice(1));
  if (!target) return;
  if (window.location.hash !== href) window.history.pushState(window.history.state, "", href);
  target.setAttribute("tabindex", "-1");
  target.focus({ preventScroll: true });
  target.scrollIntoView({ behavior: "instant" });
}

export function SiteNav() {
  const { raised, hidden } = useNavScroll();
  const [current, setCurrent] = useState<SectionHref | null>(null);
  const [open, setOpen] = useState(false);
  const [origin, setOrigin] = useState<CSSProperties>();
  const pendingJump = useRef<SectionHref | null>(null);

  // The prerendered steps stack until their viewport check runs. Re-align an
  // initial section fragment after that layout change, preserving history restores.
  useEffect(() => {
    const href = window.location.hash;
    if (
      window.location.pathname !== "/" ||
      !NAV_LINKS.some((link) => link.href === href) ||
      performance
        .getEntriesByType("navigation")
        .some(
          (entry) => entry instanceof PerformanceNavigationTiming && entry.type === "back_forward",
        )
    )
      return;

    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        if (window.location.hash === href) {
          document.getElementById(href.slice(1))?.scrollIntoView({ behavior: "instant" });
        }
      });
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  // The portal detaches after HeroUI's exit. Jump after scroll lock and focus
  // restoration have both had a frame to clear.
  const dialogRef = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    return () => {
      const href = pendingJump.current;
      pendingJump.current = null;
      if (href) requestAnimationFrame(() => requestAnimationFrame(() => jumpToSection(href)));
    };
  }, []);

  function openMenu(event: MouseEvent<HTMLButtonElement>) {
    const trigger = event.currentTarget;
    const rect = trigger.getBoundingClientRect();
    trigger.focus({ preventScroll: true });
    setCurrent(getCurrentSection());
    setOrigin({
      "--menu-x": `${rect.left + rect.width / 2}px`,
      "--menu-y": `${rect.top + rect.height / 2}px`,
    } as CSSProperties);
    setOpen(true);
  }

  return (
    <>
      <header className="l-nav" data-hidden={hidden} data-raised={raised}>
        <Wordmark />
        <div className="l-nav-controls">
          <LandingCta />
          <MenuToggle expanded={open} onPress={openMenu} />
        </div>
      </header>
      <Modal.Backdrop
        className="nav-menu-overlay"
        isDismissable={false}
        isOpen={open}
        onOpenChange={setOpen}
        style={origin}
        variant="transparent"
      >
        <NavMenu
          current={current}
          dialogRef={dialogRef}
          onJump={(href) => {
            pendingJump.current = href;
          }}
        />
      </Modal.Backdrop>
    </>
  );
}
