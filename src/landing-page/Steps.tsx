import {
  animate,
  type MotionValue,
  motion,
  useInView,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useTransform,
} from "motion/react";
import { type ComponentType, useEffect, useRef, useState } from "react";
import { SECTION_ART, type SectionArtId } from "../landing/section-art";
import { RiseText } from "./RiseText";
import { EndScene, SetupScene, WorkScene } from "./SessionScenes";

interface Step {
  readonly id: string;
  readonly art: SectionArtId;
  readonly title: string;
  readonly body: string;
  readonly Scene: ComponentType<{ t: number }>;
  /** Where the scene rests when it plays once (phones, reduced motion). */
  readonly rest: number;
  /** Seconds the once-play takes on phones, so each state stays readable. */
  readonly play: number;
  /**
   * Scene-`t` values where a state rests. Desktop scroll maps equal scroll
   * shares to each segment with eased transitions, so every state gets a
   * readable dwell plateau (~35–50vh). First must be 0, last 1.
   */
  readonly anchors: readonly number[];
}

/** Smootherstep: flat at both ends, so each anchor reads as a plateau. */
function ease(f: number) {
  return f * f * f * (f * (f * 6 - 15) + 10);
}

/**
 * Map linear step progress 0 → 1 onto scene `t`, giving each
 * anchors segment the same scroll share with a dwell at every anchor.
 */
export function dwellProgress(local: number, anchors: readonly number[]) {
  if (local <= 0) {
    return 0;
  }
  const last = anchors.length - 1;
  if (local >= 1) {
    return anchors[last] ?? 1;
  }
  const scaled = local * last;
  const k = Math.min(Math.floor(scaled), last - 1);
  const from = anchors[k] ?? 0;
  const to = anchors[k + 1] ?? 1;
  return from + (to - from) * ease(scaled - k);
}

const STEPS: readonly Step[] = [
  {
    id: "step-1",
    art: "step-1-say",
    title: "Say what you're doing.",
    body: "Type or say the task and how long you need. Pick how watchful Buddy should be: Relaxed, Focused or Locked in.",
    Scene: SetupScene,
    rest: 1,
    play: 5,
    // Typing, watching-for, duration, mode, summary: one scroll share each.
    anchors: [0, 0.42, 0.64, 0.72, 0.86, 1],
  },
  {
    id: "step-2",
    art: "step-2-work",
    title: "Work. Buddy stays quiet.",
    body: "Buddy sits in a small window in the corner. If you drift or go idle for a while, it gives you a gentle nudge, and only when it's sure.",
    Scene: WorkScene,
    // Rest on the nudge: the moment this step is about.
    rest: 0.76,
    // Step 2 runs five states (bill, drift, wondering, nudge, back),
    // so it gets more seconds than the others.
    play: 7,
    // Bill, video, curious, thinking, nudge, back: plateaus sit exactly
    // on the drift/stage thresholds in SessionScenes so each emoji holds.
    anchors: [0, 0.3, 0.4, 0.52, 0.62, 0.8, 1],
  },
  {
    id: "step-3",
    art: "step-3-done",
    title: "See how it went.",
    body: "When time's up, Buddy works out whether you finished. Not sure? It asks. Wrong? Tell it, and it takes your word for it.",
    Scene: EndScene,
    rest: 1,
    play: 5,
    // Checking, asking, answering, verdict, streak: one scroll share each.
    anchors: [0, 0.2, 0.48, 0.6, 0.74, 1],
  },
];

const OFFLINE_LINE = "Away from the computer? Buddy keeps time and checks in when you're done.";

/** Subscribes a component to a motion value, re-rendering at 1% steps. */
function useStepValue(value: MotionValue<number>) {
  const [t, setT] = useState(() => value.get());
  useMotionValueEvent(value, "change", (v) => {
    const q = Math.round(v * 100) / 100;
    setT((prev) => (prev === q ? prev : q));
  });
  return t;
}

function RevealWord({
  progress,
  range,
  children,
}: {
  progress: MotionValue<number>;
  range: [number, number];
  children: string;
}) {
  const opacity = useTransform(progress, range, [0.12, 1]);
  const y = useTransform(progress, range, ["0.18em", "0em"]);
  return (
    <motion.span className="inline-block" style={{ opacity, y }}>
      {children}
      {" "}
    </motion.span>
  );
}

/** A step line whose words light up as `progress` goes 0 → 1. */
function RevealLine({ text, progress }: { text: string; progress: MotionValue<number> }) {
  const words = text.replaceAll("'", "\u2019").split(" ");
  return (
    <span aria-hidden="true">
      {words.map((word, i) => (
        <RevealWord
          // biome-ignore lint/suspicious/noArrayIndexKey: static copy; words may repeat.
          key={i}
          progress={progress}
          range={[i / (words.length + 1), (i + 1.6) / (words.length + 1)]}
        >
          {word}
        </RevealWord>
      ))}
    </span>
  );
}

function StepArt({ id, className }: { id: SectionArtId; className?: string }) {
  const entry = SECTION_ART[id];
  return (
    <picture>
      <source sizes="(max-width: 1024px) 90vw, 45vw" srcSet={entry.avifSrcset} type="image/avif" />
      <source sizes="(max-width: 1024px) 90vw, 45vw" srcSet={entry.webpSrcset} type="image/webp" />
      <img
        alt=""
        className={className}
        decoding="async"
        height={entry.height}
        loading="lazy"
        src={entry.src}
        width={entry.width}
      />
    </picture>
  );
}

/* ---------------- Desktop: one pinned stage, three steps ---------------- */

function stepProgress(p: number, i: number) {
  // Each step owns a third of the track; a little dwell at both ends.
  const local = p * STEPS.length - i;
  return Math.min(1, Math.max(0, (local - 0.06) / 0.82));
}

function DesktopStep({
  step,
  index,
  progress,
}: {
  step: Step;
  index: number;
  progress: MotionValue<number>;
}) {
  const local = useTransform(progress, (p) => stepProgress(p, index));
  const sceneT = useTransform(local, (v) => dwellProgress(v, step.anchors));
  const t = useStepValue(sceneT);
  const active = useStepValue(
    useTransform(progress, (p): number =>
      Math.min(STEPS.length - 1, Math.floor(p * STEPS.length)) === index ? 1 : 0,
    ),
  );
  const lineProgress = useTransform(local, [0, 0.4], [0, 1]);
  const bodyOpacity = useTransform(local, [0.2, 0.42], [0, 1]);
  const { Scene } = step;

  return (
    <div
      className="l-grid absolute inset-y-0 right-[var(--l-margin)] left-[var(--l-margin)] items-center transition-[opacity,translate] duration-500 ease-out"
      style={{
        opacity: active ? 1 : 0,
        translate: active ? "0 0" : "0 24px",
        pointerEvents: active ? "auto" : "none",
      }}
    >
      <div className="col-span-5">
        <p className="t-eyebrow -rotate-3">Step {index + 1}</p>
        <h3 className="t-step mt-4">
          <span className="sr-only">{step.title}</span>
          <RevealLine progress={lineProgress} text={step.title} />
        </h3>
        <motion.p className="t-lede mt-6 max-w-[34ch]" style={{ opacity: bodyOpacity }}>
          {step.body}
        </motion.p>
        {index === 2 ? (
          <motion.p
            className="text-body mt-6 max-w-[38ch] border-l-4 border-[var(--peel-fill)] ps-4 text-[var(--muted)]"
            style={{ opacity: bodyOpacity }}
          >
            {OFFLINE_LINE}
          </motion.p>
        ) : null}
      </div>
      <div className="relative col-span-7 col-start-6 grid min-h-[72svh] place-items-center">
        <div className="absolute top-[-2%] right-[-6%] w-[74%] rotate-3">
          <StepArt className="scene-art w-full" id={step.art} />
        </div>
        <Scene t={t} />
      </div>
    </div>
  );
}

function StepRail({ progress }: { progress: MotionValue<number> }) {
  const p = useStepValue(progress);
  const current = Math.min(STEPS.length - 1, Math.floor(p * STEPS.length));
  return (
    <div
      aria-hidden="true"
      className="absolute bottom-8 left-[var(--l-margin)] flex items-center gap-3"
    >
      {STEPS.map((step, i) => (
        <span className="flex items-center gap-3" key={step.id}>
          <span
            className={`font-display grid h-9 w-9 place-items-center rounded-full border-2 font-bold transition-colors duration-300 ${
              i === current
                ? "border-[var(--print-ink)] bg-[var(--accent)] text-[var(--accent-foreground)]"
                : "border-[var(--border)] text-[var(--muted)]"
            }`}
          >
            {i + 1}
          </span>
          {i < STEPS.length - 1 ? (
            <span className="relative h-0.5 w-16 overflow-hidden rounded bg-[var(--border)]">
              <span
                className="absolute inset-y-0 left-0 bg-[var(--accent)]"
                style={{ width: `${Math.min(1, Math.max(0, p * STEPS.length - i)) * 100}%` }}
              />
            </span>
          ) : null}
        </span>
      ))}
    </div>
  );
}

function DesktopSteps() {
  const trackRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: trackRef, offset: ["start start", "end end"] });
  return (
    <div className="steps-track" ref={trackRef}>
      <div className="steps-stage">
        <ol className="l-container relative h-full list-none">
          {STEPS.map((step, i) => (
            <li className="contents" key={step.id}>
              <DesktopStep index={i} progress={scrollYProgress} step={step} />
            </li>
          ))}
          <StepRail progress={scrollYProgress} />
        </ol>
      </div>
    </div>
  );
}

/* ---------------- Phones and tablets: stacked, each scene plays once ---------------- */

function StackedStep({ step, index }: { step: Step; index: number }) {
  const ref = useRef<HTMLLIElement>(null);
  const inView = useInView(ref, { once: true, margin: "0px 0px -20% 0px" });
  const reduced = useReducedMotion();
  const value = useMotionValue(0);
  const t = useStepValue(value);
  const { Scene } = step;

  useEffect(() => {
    if (!inView) {
      return;
    }
    if (reduced) {
      value.set(step.rest);
      return;
    }
    const controls = animate(value, step.rest, {
      duration: step.play * step.rest,
      ease: "linear",
      delay: 0.3,
    });
    return () => {
      controls.stop();
    };
  }, [inView, reduced, value, step.rest, step.play]);

  return (
    <li className="grid grid-cols-1 gap-8 py-[clamp(48px,10vw,96px)] [&>*]:min-w-0" ref={ref}>
      <div>
        <p className="t-eyebrow -rotate-3">Step {index + 1}</p>
        <RiseText
          as="h3"
          className="t-step mt-3"
          label={step.title}
          words={step.title.split(" ")}
        />
        <p className="t-lede mt-5 max-w-[34ch]">{step.body}</p>
        {index === 2 ? (
          <p className="text-body mt-5 max-w-[38ch] border-l-4 border-[var(--peel-fill)] ps-4 text-[var(--muted)]">
            {OFFLINE_LINE}
          </p>
        ) : null}
      </div>
      <div className="relative grid place-items-center">
        <div className="absolute -top-6 right-[-8%] w-[70%] rotate-3 opacity-70">
          <StepArt className="scene-art w-full" id={step.art} />
        </div>
        <Scene t={t} />
      </div>
    </li>
  );
}

function StackedSteps() {
  return (
    <ol className="l-container list-none">
      {STEPS.map((step, i) => (
        <StackedStep index={i} key={step.id} step={step} />
      ))}
    </ol>
  );
}

/**
 * How a session goes. Desktop: the section pins and three steps play in
 * turn as you scroll: each step line lights up word by word and its live
 * product scene (real HeroUI components) runs alongside. Phones and reduced
 * motion: steps stack, and each scene plays once (or shows its end state).
 */
export function Steps() {
  // Both layouts render on server and client alike; steps.css picks the
  // visible one (1024px breakpoint, stacked under reduced motion). A JS
  // branch would mount the stacked list first and swap to the pinned
  // track after hydration — a layout shift.
  return (
    <section aria-labelledby="how-title" className="relative pt-[var(--l-section)]" id="how">
      <div className="l-container">
        <RiseText
          as="h2"
          className="t-title"
          id="how-title"
          label="How a session goes"
          words={["How", "a", { text: "session", className: "t-accent" }, "goes"]}
        />
      </div>
      <div className="steps-layout-desktop">
        <DesktopSteps />
      </div>
      <div className="steps-layout-stacked">
        <StackedSteps />
      </div>
    </section>
  );
}
