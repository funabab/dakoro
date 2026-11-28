import { Button } from "@heroui/react";
import { useState } from "react";
import { ICON_ART, type IconArtId } from "../landing/icon-art";
import { usePrefersReducedMotion } from "./FilmDialog";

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

function MarqueeChip({ item }: { item: MarqueeItem }) {
  const icon = ICON_ART[item.icon];
  return (
    <li className="deco-marquee-chip deco-dither-shadow inline-flex shrink-0 items-center gap-2 bg-[var(--surface)] px-4 py-2.5 font-bold">
      <img alt="" className="h-8 w-8" height={48} loading="lazy" src={icon.src} width={48} />
      {item.label}
    </li>
  );
}

function MarqueeRow({
  items,
  direction,
  paused,
  label,
}: {
  items: readonly MarqueeItem[];
  direction: "forward" | "reverse";
  paused: boolean;
  label: string;
}) {
  return (
    <div className="landing-marquee">
      <div
        className="landing-marquee-track"
        data-direction={direction}
        data-paused={paused || undefined}
        style={{ ["--marquee-duration" as string]: "60s" }}
      >
        <ul aria-label={label} className="flex list-none gap-3 pe-3">
          {items.map((item) => (
            <MarqueeChip item={item} key={item.label} />
          ))}
        </ul>
        <ul aria-hidden="true" className="landing-marquee-copy-second flex list-none gap-3 pe-3">
          {items.map((item) => (
            <MarqueeChip item={item} key={item.label} />
          ))}
        </ul>
      </div>
    </div>
  );
}

/**
 * Two task marquee rows scrolling in opposite directions. The second copy
 * is hidden from assistive tech; motion pauses on hover, on the toggle, and
 * entirely under reduced motion (static wrapped rows).
 */
export function WhoFor() {
  const prefersReduced = usePrefersReducedMotion();
  const [paused, setPaused] = useState(false);
  return (
    <section aria-labelledby="who-for-title" className="py-20 sm:py-28">
      <div className="mx-auto w-full max-w-7xl px-5 sm:px-10">
        <p className="font-display text-h1 font-bold" id="who-for-title">
          For anyone who&apos;d rather not do it alone.
        </p>
        {!prefersReduced && (
          <Button
            aria-pressed={paused}
            className="mt-4"
            onPress={() => {
              setPaused((p) => !p);
            }}
            variant="secondary"
          >
            {paused ? "Play tasks" : "Pause tasks"}
          </Button>
        )}
      </div>
      <div className="mt-8 grid gap-4">
        <MarqueeRow
          direction="forward"
          items={ROW_1}
          label="Things people do on the computer"
          paused={paused}
        />
        <MarqueeRow
          direction="reverse"
          items={ROW_2}
          label="Things people do away from the computer"
          paused={paused}
        />
      </div>
    </section>
  );
}
