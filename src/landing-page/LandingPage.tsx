import { Faq } from "./Faq";
import { FinalCta } from "./FinalCta";
import { Hero } from "./Hero";
import { PrivacySection } from "./PrivacySection";
import { SiteCursor } from "./SiteCursor";
import { SiteFooter } from "./SiteFooter";
import { SiteNav } from "./SiteNav";
import { Steps } from "./Steps";
import { useSmoothScroll } from "./useSmoothScroll";
import { WhoFor } from "./WhoFor";
import "./landing.css";

export function LandingPage() {
  useSmoothScroll();
  return (
    <div className="landing-root">
      <SiteCursor />
      <a
        className="focus:rounded-control-md sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-[60] focus:bg-[var(--accent)] focus:px-4 focus:py-2 focus:font-bold focus:text-[var(--accent-foreground)]"
        href="#main"
      >
        Skip to content
      </a>
      <SiteNav />
      <main id="main">
        <Hero />
        <WhoFor />
        <Steps />
        <PrivacySection />
        <Faq />
        <FinalCta />
      </main>
      <SiteFooter />
    </div>
  );
}
