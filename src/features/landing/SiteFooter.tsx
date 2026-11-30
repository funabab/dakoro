import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { STICKER_ART } from "./art/sticker-art";

const ERI_LINES = [
  "You've got this.",
  "One small step still counts.",
  "Start messy. Finish anyway.",
  "Five minutes is still five minutes.",
  "Proud of you for starting.",
  "Water break? Then back to it.",
] as const;

/**
 * Eri on the wordmark. Hover: a wave and a wiggle. Click: a short
 * encouraging line in a speech bubble, rotating through the set. The line
 * is also announced politely to screen readers.
 */
function FooterEri() {
  const [hover, setHover] = useState(false);
  const [lineIndex, setLineIndex] = useState<number | null>(null);
  const [wiggle, setWiggle] = useState(0);
  const reduced = useReducedMotion();
  const pose = hover || lineIndex !== null ? "eri-wave" : "eri-cheer";
  const line = lineIndex === null ? null : ERI_LINES[lineIndex];

  return (
    <span className="pointer-events-none absolute right-[-0.02em] bottom-[0.5em] h-[0.6em] w-[0.6em]">
      <AnimatePresence>
        {line ? (
          <motion.span
            animate={{ opacity: 1, scale: 1, y: 0 }}
            aria-hidden="true"
            className="deco-bubble deco-dither-shadow bubble-tail font-display pointer-events-none absolute right-[55%] bottom-[96%] block w-max max-w-[16rem] bg-[var(--surface)] px-4 py-3 text-left text-lg leading-tight font-bold tracking-normal [--tail-x:calc(100%-36px)]"
            exit={{ opacity: 0, scale: 0.9 }}
            initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.7, y: 10 }}
            key={line}
            style={{ transformOrigin: "90% 100%" }}
            transition={{ type: "spring", stiffness: 420, damping: 22 }}
          >
            {line}
          </motion.span>
        ) : null}
      </AnimatePresence>
      <span aria-live="polite" className="sr-only">
        {line ? `Eri says: ${line}` : ""}
      </span>
      <button
        aria-label="Say hi to Eri"
        className="group pointer-events-auto block h-full w-full rounded-full [clip-path:inset(8%_12%_8%_10%)] focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-[var(--focus)]"
        onClick={() => {
          setLineIndex((i) => (i === null ? 0 : (i + 1) % ERI_LINES.length));
          setWiggle((w) => w + 1);
        }}
        onPointerEnter={() => {
          setHover(true);
          setWiggle((w) => w + 1);
        }}
        onPointerLeave={() => {
          setHover(false);
        }}
        type="button"
      >
        <span className="eri-wiggle block h-full w-full" key={wiggle}>
          {(["eri-cheer", "eri-wave"] as const).map((id) => (
            <img
              alt=""
              className={`absolute inset-0 h-full w-full transition-opacity duration-150 ${
                id === pose ? "opacity-100" : "opacity-0"
              }`}
              height={STICKER_ART[id].height}
              key={id}
              loading="lazy"
              sizes="256px"
              src={STICKER_ART[id].src}
              srcSet={STICKER_ART[id].webpSrcset}
              width={STICKER_ART[id].width}
            />
          ))}
        </span>
      </button>
    </span>
  );
}

function FooterLink({ href, children }: { href: string; children: string }) {
  return (
    <a
      className="underline decoration-[var(--accent)] decoration-2 underline-offset-4 hover:decoration-4 focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
      href={href}
    >
      {children}
    </a>
  );
}

export function SiteFooter() {
  return (
    <footer className="band-melt-top l-gridlines relative overflow-clip pt-[clamp(64px,10vw,140px)]">
      <div className="l-container relative">
        <div className="l-grid text-body-l gap-y-8">
          <p className="col-span-12 max-w-[34ch] md:col-span-6">
            <strong className="font-display text-h3 font-extrabold">Dakoro</strong> (da-KOH-roh),
            from the Yoruba <em>ìdákọ̀ró</em>, &ldquo;anchor&rdquo;.
          </p>
          <p className="col-span-12 sm:col-span-6 md:col-span-3">
            {/* The submission link comes back when there is a page to point at. */}
            Made for #BuildHybridAI 2026
          </p>
          <ul className="col-span-12 grid list-none gap-1 sm:col-span-6 md:col-span-3 md:justify-items-end">
            <li>
              <FooterLink href="https://github.com/funabab/dakoro">Source code</FooterLink>
            </li>
            <li>
              <FooterLink href="/privacy">Privacy</FooterLink>
            </li>
            <li>
              <FooterLink href="/terms">Terms</FooterLink>
            </li>
            <li>
              <FooterLink href="/credits">Credits</FooterLink>
            </li>
          </ul>
        </div>

        <div className="relative mt-[clamp(96px,14vw,200px)]">
          <div className="t-wordmark relative inline-block select-none">
            <span aria-hidden="true">Dakoro</span>
            <FooterEri />
          </div>
        </div>
        <p className="text-small border-t-2 border-[var(--print-ink)] py-5 text-[var(--muted)]">
          © 2026 Funsho Abdullahi
        </p>
      </div>
    </footer>
  );
}
