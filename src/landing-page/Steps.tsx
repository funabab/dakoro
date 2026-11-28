import { Card, Chip } from "@heroui/react";
import { type MotionValue, motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { type ReactNode, useRef } from "react";
import { SECTION_ART, type SectionArtId } from "../landing/section-art";
import { BuddyAvatar } from "./BuddyAvatar";

function Word({
  progress,
  range,
  children,
}: {
  progress: MotionValue<number>;
  range: [number, number];
  children: string;
}) {
  const opacity = useTransform(progress, range, [0.15, 1]);
  return (
    <motion.span aria-hidden="true" style={{ opacity }}>
      {children}{" "}
    </motion.span>
  );
}

function RevealLine({ text, className }: { text: string; className?: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.85", "start 0.35"] });
  const words = text.split(" ");

  if (reduced) {
    return (
      <p className={className} ref={ref}>
        {text}
      </p>
    );
  }

  return (
    <p className={className} ref={ref}>
      {/* One clean sentence for assistive tech; the animated words are hidden. */}
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {words.map((word, i) => (
          <Word
            // biome-ignore lint/suspicious/noArrayIndexKey: the word list is static, so positions are stable; repeated words need the index for uniqueness.
            key={`${word}-${i}`}
            progress={scrollYProgress}
            range={[i / words.length, Math.min(1, (i + 1.5) / words.length)]}
          >
            {word}
          </Word>
        ))}
      </span>
    </p>
  );
}

function StepArt({ id }: { id: SectionArtId }) {
  const entry = SECTION_ART[id];
  return (
    <picture>
      <source sizes="(max-width: 768px) 100vw, 50vw" srcSet={entry.avifSrcset} type="image/avif" />
      <source sizes="(max-width: 768px) 100vw, 50vw" srcSet={entry.webpSrcset} type="image/webp" />
      <img
        alt={entry.alt}
        className="landing-fade-edges aspect-[4/3] w-full object-cover"
        decoding="async"
        height={entry.height}
        loading="lazy"
        src={entry.src}
        width={entry.width}
      />
    </picture>
  );
}

function Step1Card() {
  return (
    <Card className="deco-example-card max-w-xs p-4">
      <p className="font-bold">Pay the electricity bill</p>
      <p className="text-small mt-1 text-[var(--muted)]">
        25 min · <Chip size="sm">Focused</Chip>
      </p>
    </Card>
  );
}

function Step2Card() {
  return (
    <div className="deco-bubble deco-dither-shadow max-w-xs bg-[var(--surface)] p-4">
      <div className="flex items-center gap-3">
        <BuddyAvatar />
        <p className="text-body font-bold">Still with me? The bill tab&apos;s waiting.</p>
      </div>
    </div>
  );
}

function Step3Card() {
  return (
    <Card className="deco-example-card max-w-xs p-4">
      <p className="font-bold">Done · paid the electricity bill</p>
      <p className="text-small mt-1 text-[var(--muted)]">
        <Chip color="success" size="sm">
          Streak 4 days
        </Chip>
      </p>
    </Card>
  );
}

const STEPS = [
  {
    id: "step-1",
    art: "step-1-say",
    title: "Say what you're doing.",
    body: "Type or say the task and how long you need. Pick how watchful Buddy should be: Relaxed, Focused or Locked in.",
    card: <Step1Card />,
  },
  {
    id: "step-2",
    art: "step-2-work",
    title: "Work. Buddy stays quiet.",
    body: "Buddy sits in a small window in the corner. If you drift or go idle for a while, it gives you a gentle nudge, and only when it's sure.",
    card: <Step2Card />,
  },
  {
    id: "step-3",
    art: "step-3-done",
    title: "See how it went.",
    body: "When time's up, Buddy works out whether you finished. Not sure? It asks. Wrong? Tell it, and it takes your word for it.",
    card: <Step3Card />,
  },
] as const satisfies readonly {
  id: string;
  art: SectionArtId;
  title: string;
  body: string;
  card: ReactNode;
}[];

export function Steps() {
  return (
    <section aria-labelledby="how-title" className="py-20 sm:py-28" id="how">
      <div className="mx-auto w-full max-w-7xl px-5 sm:px-10">
        <h2 className="font-display text-h1 font-bold" id="how-title">
          How a session goes
        </h2>
      </div>
      <ol className="mt-4 list-none">
        {STEPS.map((step, i) => (
          <li className="md:min-h-[170vh]" key={step.id}>
            <div className="mx-auto grid w-full max-w-7xl items-center gap-8 px-5 py-14 sm:px-10 md:sticky md:top-0 md:min-h-screen md:grid-cols-2 md:py-0">
              <div>
                <p className="font-hand text-h2 text-[var(--peel-ink)]">Step {i + 1}</p>
                <RevealLine
                  className="font-display text-h1 mt-2 font-bold text-balance"
                  text={step.title}
                />
                <RevealLine className="text-body-l mt-4 max-w-xl text-pretty" text={step.body} />
                {i === 2 ? (
                  <p className="text-body mt-6 text-[var(--muted)]">
                    Away from the computer? Buddy keeps time and checks in when you&apos;re done.
                  </p>
                ) : null}
              </div>
              <div className="relative">
                <div className="deco-frame overflow-hidden">
                  <StepArt id={step.art} />
                </div>
                <div aria-hidden="true" className="absolute -right-2 -bottom-8 sm:-right-6">
                  {step.card}
                </div>
              </div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
