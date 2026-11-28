import { Link } from "@heroui/react";
import { SECTION_ART } from "../landing/section-art";
import { STICKER_ART } from "../landing/sticker-art";

const FACTS = [
  {
    sticker: "eri-wave",
    title: "Read on your device",
    body: "Buddy reads your screen with the AI built into Chrome. Screenshots never leave your computer.",
  },
  {
    sticker: "eri-think",
    title: "Only a short note goes out",
    body: "At the end, a text note of what Buddy saw is sent to check whether you finished. It's never stored.",
  },
  {
    sticker: "eri-cheer",
    title: "No extension, no tracker",
    body: "Dakoro is a web page. You share your screen for a session and stop whenever you like.",
  },
] as const;

export function PrivacySection() {
  const art = SECTION_ART.privacy;
  return (
    <section aria-labelledby="privacy-title" className="py-20 sm:py-28" id="privacy">
      <div className="mx-auto w-full max-w-7xl px-5 sm:px-10">
        <h2
          className="font-display text-display-l max-w-4xl font-extrabold text-balance"
          id="privacy-title"
        >
          Buddy watches. Nobody else does.
        </h2>
        <div className="mt-10 grid items-center gap-10 md:grid-cols-2">
          <div className="deco-frame overflow-hidden">
            <picture>
              <source
                sizes="(max-width: 768px) 100vw, 50vw"
                srcSet={art.avifSrcset}
                type="image/avif"
              />
              <source
                sizes="(max-width: 768px) 100vw, 50vw"
                srcSet={art.webpSrcset}
                type="image/webp"
              />
              <img
                alt={art.alt}
                className="aspect-[4/3] w-full object-cover"
                decoding="async"
                height={art.height}
                loading="lazy"
                src={art.src}
                width={art.width}
              />
            </picture>
          </div>
          <ul className="grid list-none gap-4">
            {FACTS.map((fact) => {
              const sticker = STICKER_ART[fact.sticker];
              return (
                <li
                  className="deco-sticker deco-dither-shadow bg-[var(--surface)] p-4"
                  key={fact.title}
                >
                  <div className="flex items-start gap-3">
                    <img
                      alt=""
                      className="h-12 w-12 shrink-0"
                      height={sticker.height}
                      loading="lazy"
                      src={sticker.src}
                      width={sticker.width}
                    />
                    <div>
                      <h3 className="font-display text-h3 font-bold">{fact.title}</h3>
                      <p className="text-body mt-1">{fact.body}</p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
        <p className="mt-8">
          <Link href="/privacy">Read the privacy policy</Link>
        </p>
      </div>
    </section>
  );
}
