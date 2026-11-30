import { ArrowIcon } from "./icons";

/**
 * The landing page's single call to action: "Meet Buddy", straight into the
 * app, in every browser (owner, 2026-11-30). It used to swap to a "Get the
 * link" panel outside desktop Chrome; the cloud reader means a browser
 * without Gemini Nano can run Dakoro, so nobody is turned away here.
 *
 * A plain anchor with the design-system button classes: HeroUI's Button is
 * a <button> only, and this link must work with JS disabled.
 */
export function LandingCta({ size = "md" }: { size?: "md" | "lg" }) {
  const sizeClass = size === "lg" ? "button--lg landing-cta-lg" : "button--md";

  return (
    <a className={`button ${sizeClass} button--primary`} href="/app">
      Meet Buddy
      <ArrowIcon />
    </a>
  );
}
