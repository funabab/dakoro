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
    <div className="marquee-band" style={{ rotate: `${tilt}deg` }}>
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

/**
 * The lead-in at statement size, then two tilted strips of task stickers
 * moving in opposite directions. Hovering a strip pauses it; reduced motion
 * shows static wrapped rows. The second copy is hidden from assistive tech.
 * (No pause button: owner decision, round 1 feedback item 3.)
 */
export function WhoFor() {
  const eri = STICKER_ART["eri-think"];
  return (
    <section aria-labelledby="who-for-title" className="l-section relative">
      <div className="l-container">
        <RiseText
          as="h2"
          className="t-statement"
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
            {
              text: "alone.",
              className: "t-peel",
              after: (
                <img
                  alt=""
                  className="eri-bob ml-[0.05em] inline-block h-[0.95em] w-[0.95em] -translate-y-[0.06em] align-bottom"
                  height={eri.height}
                  loading="lazy"
                  sizes="200px"
                  src={eri.src}
                  srcSet={eri.webpSrcset}
                  width={eri.width}
                />
              ),
            },
          ]}
        />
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
