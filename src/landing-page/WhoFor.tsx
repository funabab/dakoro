import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { ICON_ART, type IconArtId } from "../landing/icon-art";
import { STICKER_ART } from "../landing/sticker-art";
import { RiseText } from "./RiseText";

interface MarqueeItem {
  readonly label: string;
  readonly icon: IconArtId;
}

const ROW_1: readonly MarqueeItem[] = [
  { label: "Finishing my thesis chapter", icon: "icon-thesis" },
  { label: "Answering 40 emails", icon: "icon-email" },
  { label: "Paying the electricity bill", icon: "icon-bill" },
  { label: "Fixing that one bug", icon: "icon-bug" },
  { label: "Writing a cover letter", icon: "icon-letter" },
  { label: "Editing the vlog", icon: "icon-video" },
  { label: "Filing my taxes", icon: "icon-taxes" },
  { label: "Reviewing a pull request", icon: "icon-review" },
  { label: "Planning next week", icon: "icon-plan" },
  { label: "Making a mood board", icon: "icon-moodboard" },
];

const ROW_2: readonly MarqueeItem[] = [
  { label: "Revising for an exam", icon: "icon-exam" },
  { label: "Cooking dinner for the week", icon: "icon-cook" },
  { label: "Changing the car's oil", icon: "icon-car" },
  { label: "Folding the laundry mountain", icon: "icon-laundry" },
  { label: "Practising guitar", icon: "icon-guitar" },
  { label: "Clearing the garage", icon: "icon-garage" },
  { label: "Homework on paper", icon: "icon-homework" },
  { label: "Watering the plants", icon: "icon-plants" },
  { label: "Sketching for 30 minutes", icon: "icon-sketch" },
  { label: "Reading two chapters", icon: "icon-reading" },
];

function MarqueeChip({ item, tilt }: { item: MarqueeItem; tilt: number }) {
  const icon = ICON_ART[item.icon];
  return (
    <li
      className="marquee-chip deco-marquee-chip deco-dither-shadow"
      style={{ rotate: `${tilt}deg` }}
    >
      <img
        alt=""
        height={48}
        loading="lazy"
        sizes="40px"
        src={icon.src}
        srcSet={icon.webpSrcset}
        width={48}
      />
      {item.label}
    </li>
  );
}

// A small, fixed wobble per chip so the strip reads as hand-placed stickers.
const WOBBLE = [-1.2, 0.8, -0.4, 1.1, -0.9, 0.5, -1.4, 0.9, -0.3, 1.3];

function MarqueeRow({
  items,
  direction,
  label,
  duration,
  tilt,
}: {
  items: readonly MarqueeItem[];
  direction: "forward" | "reverse";
  label: string;
  duration: string;
  tilt: number;
}) {
  return (
    <div className="marquee-band" style={{ ["--marquee-tilt" as string]: `${tilt}deg` }}>
      <div className="marquee">
        <div
          className="marquee-track"
          data-direction={direction}
          style={{ ["--marquee-duration" as string]: duration }}
        >
          <ul aria-label={label} className="marquee-list">
            {items.map((item, i) => (
              <MarqueeChip item={item} key={item.label} tilt={WOBBLE[i % WOBBLE.length] ?? 0} />
            ))}
          </ul>
          <ul aria-hidden="true" className="marquee-list marquee-copy">
            {items.map((item, i) => (
              <MarqueeChip item={item} key={item.label} tilt={WOBBLE[i % WOBBLE.length] ?? 0} />
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

const ERI_LINES = [
  "Let’s do this.",
  "One task at a time.",
  "I’ll sit with you.",
  "Start messy. Finish anyway.",
  "Snacks help. Just saying.",
  "You’ve got this.",
] as const;

/**
 * Eri tucked against the headline's last word. A real button ("Say hi to
 * Eri"): click (or Enter/Space) hops Eri and pops a speech bubble that
 * rotates through short lines, announced politely via a live region.
 * Reduced motion: the line still changes, without the hop.
 */
function WhoForEri() {
  const eri = STICKER_ART["eri-think"];
  const [lineIndex, setLineIndex] = useState<number | null>(null);
  const [hops, setHops] = useState(0);
  const reduced = useReducedMotion();
  const line = lineIndex === null ? null : ERI_LINES[lineIndex % ERI_LINES.length];

  return (
    <span className="relative ml-[0.08em] inline-block h-[0.95em] w-[0.95em] -translate-y-[0.06em] align-bottom">
      <AnimatePresence>
        {line ? (
          <motion.span
            animate={{ opacity: 1, scale: 1, y: 0 }}
            aria-hidden="true"
            className="deco-bubble deco-dither-shadow bubble-tail bubble-tail-top font-display absolute top-[112%] left-1/2 z-10 block w-max max-w-[12rem] -translate-x-1/2 bg-[var(--surface)] px-4 py-3 text-left text-lg leading-tight font-bold tracking-normal [--tail-x:calc(50%-9px)]"
            exit={{ opacity: 0, scale: 0.9 }}
            initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.7, y: -10 }}
            key={line}
            style={{ transformOrigin: "50% 0%" }}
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
        className="block h-full w-full rounded-full focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-[var(--focus)]"
        onClick={() => {
          setLineIndex((i) => (i === null ? 0 : (i + 1) % ERI_LINES.length));
          setHops((h) => h + 1);
        }}
        type="button"
      >
        <motion.span
          animate={hops === 0 || reduced ? { y: 0 } : { y: [0, -10, 0] }}
          className="block h-full w-full"
          initial={false}
          key={hops}
          transition={{ duration: 0.45, ease: "easeOut" }}
        >
          <img
            alt=""
            className="eri-bob h-full w-full"
            height={eri.height}
            loading="lazy"
            sizes="(min-width: 768px) 15vw, 56px"
            src={eri.src}
            srcSet={eri.webpSrcset}
            width={eri.width}
          />
        </motion.span>
      </button>
    </span>
  );
}

/**
 * The lead-in at statement size, then two tilted strips of task stickers
 * moving in opposite directions. Hovering a strip pauses it; reduced motion
 * shows static wrapped rows. The second copy is hidden from assistive tech.
 * (No pause button: owner decision, round 1 feedback item 3.)
 */
export function WhoFor() {
  return (
    <section aria-labelledby="who-for-title" className="l-section relative" data-band="who-for">
      <div className="l-container">
        {/* Eri is a sibling of the heading, not inside it: Chrome drops a
            heading's role when it contains an interactive control (WCAG
            1.3.1/2.4.6). The wrapper carries the statement size so Eri's em
            sizing resolves against the display type, and its z-index keeps
            Eri's bubble above the transformed marquee bands that follow. */}
        <div className="t-statement relative z-10">
          <RiseText
            as="h2"
            className="t-statement inline"
            id="who-for-title"
            label="For anyone who'd rather not do it alone."
            words={[
              "For",
              "anyone",
              "who’d",
              "rather",
              "not",
              "do",
              "it",
              { text: "alone.", className: "t-peel" },
            ]}
          />
          <WhoForEri />
        </div>
      </div>
      <div className="mt-[clamp(48px,7vw,112px)] grid gap-[clamp(8px,1.4vw,20px)]">
        <MarqueeRow
          direction="forward"
          duration="70s"
          items={ROW_1}
          label="Things people do on the computer"
          tilt={-2}
        />
        <MarqueeRow
          direction="reverse"
          duration="80s"
          items={ROW_2}
          label="Things people do away from the computer"
          tilt={1.2}
        />
      </div>
    </section>
  );
}
