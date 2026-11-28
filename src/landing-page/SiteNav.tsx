import { Drawer } from "@heroui/react";
import { ClientOnly } from "@tanstack/react-router";
import { motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import lockupDark from "../assets/brand/logo-lockup-dark.svg";
import lockupLight from "../assets/brand/logo-lockup-light.svg";
import { useThemeState } from "../design-system/theme";
import { STICKER_ART } from "../landing/sticker-art";
import { MenuIcon, MoonIcon, SunIcon } from "./icons";
import { LandingCta } from "./LandingCta";

const NAV_LINKS = [
  { href: "/#how", label: "How it works" },
  { href: "/#privacy", label: "Privacy" },
  { href: "/#faq", label: "FAQ" },
] as const;

function Wordmark() {
  return (
    <a
      aria-label="Dakoro home"
      className="l-nav-item focus-visible:rounded-control-md shrink-0 px-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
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

/** Light/dark switch in the nav's 44px control size. Reads the theme on the client only. */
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

function MobileMenu() {
  const [open, setOpen] = useState(false);
  const reduced = useReducedMotion();
  const eri = STICKER_ART["eri-wave"];
  return (
    <>
      <button
        aria-expanded={open}
        aria-label={open ? "Close menu" : "Open menu"}
        className="l-icon-button md:hidden"
        onClick={() => {
          setOpen(true);
        }}
        type="button"
      >
        <MenuIcon className="h-5 w-5" open={open} />
      </button>
      <Drawer.Backdrop isDismissable isOpen={open} onOpenChange={setOpen}>
        <Drawer.Content className="landing-menu" placement="top">
          <Drawer.Dialog aria-label="Menu" className="relative overflow-hidden px-5 pt-5 pb-8">
            <div className="flex h-11 items-center justify-between">
              <span className="t-eyebrow">Where to?</span>
              <Drawer.CloseTrigger aria-label="Close menu" className="l-icon-button" />
            </div>
            <nav aria-label="Site sections" className="mt-4">
              <ul className="grid">
                {NAV_LINKS.map(({ href, label }, i) => (
                  <motion.li
                    animate={{ opacity: 1, x: 0 }}
                    initial={reduced ? false : { opacity: 0, x: -24 }}
                    key={label}
                    transition={{
                      delay: 0.08 + i * 0.06,
                      type: "spring",
                      stiffness: 380,
                      damping: 26,
                    }}
                  >
                    <a
                      className="l-menu-link border-b-2 border-[var(--border)]"
                      href={href}
                      onClick={() => {
                        setOpen(false);
                      }}
                    >
                      {label}
                      <span aria-hidden="true" className="text-h3 font-sans text-[var(--accent)]">
                        →
                      </span>
                    </a>
                  </motion.li>
                ))}
              </ul>
            </nav>
            <div className="mt-8 flex items-center gap-3">
              <SafeThemeSwitch />
              <span className="text-small text-[var(--muted)]">Light or dark</span>
            </div>
            <img
              alt=""
              className="pointer-events-none absolute -right-4 -bottom-6 h-36 w-36 -rotate-6"
              height={eri.height}
              src={eri.src}
              width={eri.width}
            />
          </Drawer.Dialog>
        </Drawer.Content>
      </Drawer.Backdrop>
    </>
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

function NavGroup({ className, children }: { className?: string; children: ReactNode }) {
  return <span className={`l-nav-group${className ? ` ${className}` : ""}`}>{children}</span>;
}

/**
 * Nav shape explorer (owner round 2, item 11c): `?nav=a` (default, rounded
 * rectangle), `?nav=b` (islands), `?nav=c` (no container). The param is read
 * after mount so the prerender always matches the default.
 */
function useNavVariant(): "a" | "b" | "c" {
  const [variant, setVariant] = useState<"a" | "b" | "c">("a");
  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get("nav");
    setVariant(param === "b" || param === "c" ? param : "a");
  }, []);
  return variant;
}

export function SiteNav() {
  const { raised, hidden } = useNavState();
  const variant = useNavVariant();
  return (
    <header className="l-nav" data-hidden={hidden} data-nav={variant} data-raised={raised}>
      <div className="l-container">
        <nav aria-label="Site" className="l-nav-bar">
          <NavGroup className="l-nav-group-logo">
            <Wordmark />
          </NavGroup>
          <NavGroup className="l-nav-group-links">
            <ul className="ml-2 hidden items-center md:flex">
              {NAV_LINKS.map(({ href, label }) => (
                <li className="l-nav-item" key={label}>
                  <a className="l-nav-link" href={href}>
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </NavGroup>
          <span className="l-nav-spacer" aria-hidden="true" />
          <NavGroup className="l-nav-group-actions">
            <span className="hidden md:contents">
              <SafeThemeSwitch />
            </span>
            <span className="l-nav-item">
              <LandingCta />
            </span>
            <MobileMenu />
          </NavGroup>
        </nav>
      </div>
    </header>
  );
}
