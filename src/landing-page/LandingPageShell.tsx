import type { ReactNode } from "react";
import "../landing-page/landing.css";
import { SiteCursor } from "./SiteCursor";
import { SiteFooter } from "./SiteFooter";
import { SiteNav } from "./SiteNav";
import { useSmoothScroll } from "./useSmoothScroll";

/**
 * Narrow prose shell for the /privacy and /terms pages: nav, a readable
 * column (at most ~70 characters wide), and the footer.
 */
export function LandingPageShell({ title, children }: { title: string; children: ReactNode }) {
  useSmoothScroll();
  return (
    <>
      <SiteCursor />
      <a
        className="focus:rounded-control-md sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-[60] focus:bg-[var(--accent)] focus:px-4 focus:py-2 focus:font-bold focus:text-[var(--accent-foreground)]"
        href="#main"
      >
        Skip to content
      </a>
      <SiteNav />
      <main id="main">
        <article className="mx-auto w-full max-w-[70ch] px-5 py-14 sm:px-10 sm:py-20">
          <h1 className="font-display text-h1 font-bold">{title}</h1>
          <div className="landing-prose [&_h2]:font-display [&_h2]:text-h2 mt-8 grid gap-5 [&_h2]:mt-4 [&_h2]:font-bold">
            {children}
          </div>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
