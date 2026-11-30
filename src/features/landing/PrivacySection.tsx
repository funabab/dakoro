import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { useRef } from "react";
import { SECTION_ART } from "./art/section-art";
import { ArrowIcon } from "./icons";
import { RiseText } from "./RiseText";

const FACTS = [
  {
    title: "Read on your device",
    body: "Buddy reads your screen on your computer, with the AI built into Chrome where it can run. Screenshots never leave it.",
    tilt: -2,
    tint: "bg-[var(--surface)]",
  },
  {
    title: "Only text goes out",
    body: "At the end, a short text note checks whether you finished. Where Chrome's AI can't run, the words on your screen go too, with private details taken out. None of it is stored.",
    tilt: 1.5,
    tint: "bg-[var(--accent-soft)]",
  },
  {
    title: "No extension, no tracker",
    body: "Dakoro is a web page. You share your screen for a session and stop whenever you like.",
    tilt: -1,
    tint: "bg-[var(--warning-soft)]",
  },
] as const;

/**
 * Privacy: one giant line with the padlock painting tucked between its two
 * halves, then three short facts set like stickers on the paper.
 */
export function PrivacySection() {
  const art = SECTION_ART.privacy;
  const reduced = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const artY = useTransform(scrollYProgress, [0, 1], reduced ? ["0%", "0%"] : ["30%", "-20%"]);
  const artRotate = useTransform(scrollYProgress, [0, 1], reduced ? [6, 6] : [12, 3]);

  return (
    <section
      aria-labelledby="privacy-title"
      className="l-section relative"
      data-band="privacy"
      data-scheme="dark"
      id="privacy"
    >
      <div className="l-container relative" ref={ref}>
        <RiseText
          as="h2"
          className="t-statement relative z-[1]"
          id="privacy-title"
          label="Buddy watches. Nobody else does."
          words={[
            "Buddy",
            "watches.",
            { text: "Nobody", className: "t-accent" },
            { text: "else", className: "t-accent" },
            { text: "does.", className: "t-accent" },
          ]}
        />
        <motion.div
          className="pointer-events-none absolute -top-[4%] right-[var(--l-margin)] z-[2] hidden w-[clamp(150px,21vw,300px)] md:block"
          style={{ y: artY, rotate: artRotate }}
        >
          <picture>
            <source sizes="30vw" srcSet={art.avifSrcset} type="image/avif" />
            <source sizes="30vw" srcSet={art.webpSrcset} type="image/webp" />
            <img
              alt={art.alt}
              className="deco-frame aspect-[4/5] w-full object-cover object-[50%_85%] shadow-[6px_6px_0_var(--print-ink)]"
              decoding="async"
              height={art.height}
              loading="lazy"
              src={art.src}
              width={art.width}
            />
          </picture>
        </motion.div>

        <ul className="l-grid relative z-[1] mt-[clamp(56px,8vw,128px)] list-none gap-y-8">
          {FACTS.map((fact, i) => (
            <motion.li
              className={`deco-sticker deco-dither-shadow col-span-12 p-6 sm:col-span-6 lg:col-span-4 ${fact.tint}`}
              initial={reduced ? false : { opacity: 0, y: 48, rotate: fact.tilt * 4 }}
              key={fact.title}
              style={{ rotate: `${fact.tilt}deg` }}
              transition={{ type: "spring", stiffness: 240, damping: 20, delay: i * 0.09 }}
              viewport={{ once: true, margin: "0px 0px -10% 0px" }}
              whileInView={{ opacity: 1, y: 0, rotate: fact.tilt }}
            >
              <h3 className="font-display text-h2 font-extrabold tracking-tight">{fact.title}</h3>
              <p className="text-body-l mt-3">{fact.body}</p>
            </motion.li>
          ))}
        </ul>

        <a className="button button--lg button--outline mt-12" href="/privacy">
          Read the privacy policy
          <ArrowIcon />
        </a>
      </div>
    </section>
  );
}
