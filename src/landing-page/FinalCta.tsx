import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { useRef } from "react";
import { SECTION_ART } from "../landing/section-art";
import { LandingCta } from "./LandingCta";
import { RiseText } from "./RiseText";

/**
 * The closing band: the dusk walk painted edge to edge, the question set
 * huge across the sky, one line and the call to action. The painting drifts
 * slower than the page (parallax), except under reduced motion.
 */
export function FinalCta() {
  const art = SECTION_ART["cta-dusk"];
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], reduced ? ["0%", "0%"] : ["-10%", "6%"]);
  const scale = useTransform(scrollYProgress, [0, 1], reduced ? [1.1, 1.1] : [1.22, 1.08]);

  return (
    <section aria-labelledby="cta-title" className="cta-band" data-band="cta" ref={ref}>
      <motion.div aria-hidden="true" className="absolute inset-0 -z-10" style={{ y, scale }}>
        <picture>
          <source sizes="100vw" srcSet={art.avifSrcset} type="image/avif" />
          <source sizes="100vw" srcSet={art.webpSrcset} type="image/webp" />
          <img
            alt=""
            className="h-full w-full object-cover object-[50%_70%]"
            decoding="async"
            height={art.height}
            loading="lazy"
            src={art.src}
            width={art.width}
          />
        </picture>
      </motion.div>
      <div aria-hidden="true" className="cta-scrim absolute inset-0 -z-10" />
      <div aria-hidden="true" className="cta-edge-top absolute inset-x-0 top-0 -z-10 h-40" />

      <div className="l-container relative flex min-h-[inherit] flex-col pt-[clamp(120px,16vw,220px)] pb-[clamp(64px,10vw,140px)]">
        <RiseText
          as="h2"
          className="t-statement max-w-[14ch] text-[var(--l-on-art)]"
          id="cta-title"
          label="What are we getting done today?"
          words={["What", "are", "we", "getting", "done", "today?"]}
        />
        <div className="mt-auto flex flex-col items-start gap-6 pt-16 md:flex-row md:items-center md:gap-10">
          <p className="t-lede max-w-[30ch] font-bold text-[var(--l-on-art)] [text-shadow:0_1px_12px_rgb(29_23_41/60%)]">
            No sign-up needed to try. Start as a guest and save your progress later.
          </p>
          <LandingCta size="lg" />
        </div>
      </div>
    </section>
  );
}
