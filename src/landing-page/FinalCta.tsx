import { SECTION_ART } from "../landing/section-art";
import { LandingCta } from "./LandingCta";

export function FinalCta() {
  const art = SECTION_ART["cta-dusk"];
  return (
    <section aria-labelledby="final-cta-title" className="relative overflow-hidden">
      <div aria-hidden="true" className="absolute inset-0">
        <picture>
          <source sizes="100vw" srcSet={art.avifSrcset} type="image/avif" />
          <source sizes="100vw" srcSet={art.webpSrcset} type="image/webp" />
          <img
            alt=""
            className="h-full w-full object-cover"
            decoding="async"
            height={art.height}
            loading="lazy"
            src={art.src}
            width={art.width}
          />
        </picture>
      </div>
      <div aria-hidden="true" className="landing-hero-scrim absolute inset-0" />
      <div className="relative mx-auto w-full max-w-7xl px-5 py-28 sm:px-10 sm:py-40">
        <h2
          className="font-display text-display-l max-w-4xl font-extrabold text-balance text-white"
          id="final-cta-title"
        >
          What are we getting done today?
        </h2>
        <p className="text-body-l mt-4 max-w-xl text-white/90">
          No sign-up needed to try. Start as a guest and save your progress later.
        </p>
        <div className="mt-8">
          <LandingCta />
        </div>
      </div>
    </section>
  );
}
