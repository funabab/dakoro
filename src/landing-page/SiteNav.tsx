import { Button, Dropdown, Link } from "@heroui/react";
import { ClientOnly } from "@tanstack/react-router";
import lockupDark from "../assets/brand/logo-lockup-dark.svg";
import lockupLight from "../assets/brand/logo-lockup-light.svg";
import { ThemeToggle } from "../design-system/theme";
import { LandingCta } from "./LandingCta";

const NAV_LINKS = [
  { href: "#how", label: "How it works" },
  { href: "#privacy", label: "Privacy" },
  { href: "#faq", label: "FAQ" },
] as const;

function Wordmark() {
  return (
    <Link aria-label="Dakoro home" href="/">
      <img
        alt="Dakoro"
        className="h-8 w-auto dark:hidden"
        height={56}
        src={lockupLight}
        width={219}
      />
      <img
        alt=""
        className="hidden h-8 w-auto dark:block"
        height={56}
        src={lockupDark}
        width={219}
      />
    </Link>
  );
}

/** Prerender-safe theme control: the toggle reads the theme only on the client. */
function SafeThemeToggle() {
  return (
    <ClientOnly
      fallback={
        <Button isDisabled variant="secondary">
          Theme
        </Button>
      }
    >
      <ThemeToggle />
    </ClientOnly>
  );
}

function MobileMenu() {
  return (
    <Dropdown>
      <Button aria-label="Open navigation menu" variant="secondary">
        <svg
          aria-hidden="true"
          className="h-5 w-5"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          viewBox="0 0 20 20"
        >
          <path d="M3 5h14M3 10h14M3 15h14" strokeLinecap="round" />
        </svg>
      </Button>
      <Dropdown.Popover>
        <Dropdown.Menu aria-label="Site sections">
          {NAV_LINKS.map(({ href, label }) => (
            <Dropdown.Item href={href} id={label} key={label}>
              {label}
            </Dropdown.Item>
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}

function MobileMenuWrapper() {
  return (
    <span className="sm:hidden">
      <MobileMenu />
    </span>
  );
}

export function SiteNav() {
  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--background)]/85 backdrop-blur-md">
      <nav
        aria-label="Site"
        className="mx-auto flex w-full max-w-7xl items-center gap-3 px-5 py-3 sm:px-10"
      >
        <Wordmark />
        <ul className="ml-6 hidden items-center gap-5 sm:flex">
          {NAV_LINKS.map(({ href, label }) => (
            <li key={label}>
              <Link href={href}>{label}</Link>
            </li>
          ))}
        </ul>
        <span className="ms-auto flex items-center gap-2 sm:gap-3">
          <SafeThemeToggle />
          <MobileMenuWrapper />
          <LandingCta />
        </span>
      </nav>
    </header>
  );
}
