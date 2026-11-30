import { Accordion } from "@heroui/react";
import { AnimatePresence, motion, useReducedMotion, useSpring } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { STICKER_ART, type StickerArtId } from "./art/sticker-art";
import { RiseText } from "./RiseText";

const ITEMS = [
  {
    question: "What's a body double?",
    answer:
      "Someone who works beside you while you do a task. Lots of people, especially people with ADHD, find it easier to start and keep going when they're not alone. Buddy is a body double that's always free.",
    eri: "Someone beside you. That's the trick.",
  },
  {
    question: "Does Buddy replace a real body double?",
    answer:
      "No. Working beside a real person is better, and we won't pretend otherwise. Buddy is for the times that's hard to arrange: no booking, no waiting for someone to be free. Open it and start.",
    eri: "Real people first. Buddy's the backup.",
  },
  {
    question: "Does Buddy see my screen?",
    answer:
      "Only while you share it for an on-screen session. It is read on your computer: by Chrome's built-in AI where that can run, and by a small text reader where it can't. Screenshots are never uploaded or saved.",
    eri: "Only while you share. Pictures stay on your laptop.",
  },
  {
    question: "What leaves my computer?",
    answer:
      "At the end of an on-screen session, a short text note of what Buddy saw goes to Google's Gemini to decide whether you finished. If your computer can't run Chrome's built-in AI, the words on your screen go to Gemini during the session too, after private details such as emails, card numbers and passwords are taken out; Dakoro tells you so before your first session. Nothing sent is stored. Dakoro keeps only the result and a one-line summary.",
    eri: "Text only. Never pictures.",
  },
  {
    question: "Will Buddy nag me?",
    answer:
      "No. It speaks at the start and the end. In between it nudges only when it's confident you've drifted, and you choose how watchful it is.",
    eri: "Nope. One gentle nudge, only when it's sure.",
  },
  {
    question: "What if Buddy gets it wrong?",
    answer:
      "Tell it. If Buddy thinks you didn't finish and you did, one tap marks the session done.",
    eri: "One tap. Your word wins.",
  },
  {
    question: "What do I need?",
    answer:
      "A browser on a laptop or desktop. Chrome works best: the first time, Dakoro downloads Chrome's on-device AI (a few gigabytes) and Buddy's voice (about 66 MB). In another browser, or if your computer can't run Chrome's AI, it downloads a small text reader instead (about 15 MB).",
    eri: "A browser on a computer. That's it.",
  },
  {
    question: "Can I use it on my phone?",
    answer:
      "You can read this page on any device. Sessions are made for a computer, because that's where Buddy can read a shared screen.",
    eri: "Read here, focus there.",
  },
  {
    question: "Does it cost anything?",
    answer: "No. Dakoro is free, and it stays free for as long as it runs.",
    eri: "Free. Really.",
  },
] as const;

const IDLE_LINE = "Pick a question. I'll wait.";

const ALL_LINES = [IDLE_LINE, ...ITEMS.map((item) => item.eri)];

/**
 * Eri beside the questions: leans toward the pointer, bobs when idle,
 * points at the answer while one is open and says a short line about it.
 * Eri is a real button ("Say hi to Eri"): each click rotates to the next
 * line, announced politely via a live region (the bubble itself stays
 * hidden from assistive tech because the answers carry the content).
 * Reduced motion keeps the pose swaps and line changes but drops the hop.
 */
function EriStage({ openIndex }: { openIndex: number | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const rotate = useSpring(0, { stiffness: 140, damping: 14 });
  const x = useSpring(0, { stiffness: 140, damping: 16 });
  const y = useSpring(0, { stiffness: 140, damping: 16 });
  // Taps since the open question last changed. The parent keys this
  // stage by the open question, so opening a question resets the rotation
  // to that question's line.
  const [extra, setExtra] = useState(0);
  const [hops, setHops] = useState(0);

  useEffect(() => {
    if (reduced) {
      return;
    }
    const onMove = (event: PointerEvent) => {
      const el = ref.current;
      if (!el) {
        return;
      }
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight) {
        return;
      }
      const dx = event.clientX - (r.left + r.width / 2);
      const dy = event.clientY - (r.top + r.height / 2);
      const clampTo = (v: number, m: number) => Math.max(-m, Math.min(m, v));
      rotate.set(clampTo(dx / 70, 8));
      x.set(clampTo(dx / 50, 10));
      y.set(clampTo(dy / 60, 6));
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
    };
  }, [reduced, rotate, x, y]);

  const pose: StickerArtId = openIndex === null ? "eri-think" : "eri-point";
  const base = openIndex === null ? 0 : openIndex + 1;
  const line = ALL_LINES[(base + extra) % ALL_LINES.length] ?? IDLE_LINE;

  return (
    <div className="flex items-end gap-4 lg:grid lg:justify-items-start" ref={ref}>
      <AnimatePresence mode="wait">
        <motion.p
          animate={{ opacity: 1, scale: 1, y: 0 }}
          aria-hidden="true"
          className="deco-bubble deco-dither-shadow bubble-tail font-display order-2 max-w-[15rem] bg-[var(--surface)] px-4 py-3 text-xl leading-tight font-bold lg:order-1"
          exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.9, y: 6 }}
          initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.75, y: 10 }}
          key={line}
          style={{ transformOrigin: "20% 100%" }}
          transition={{ type: "spring", stiffness: 420, damping: 22 }}
        >
          {line}
        </motion.p>
      </AnimatePresence>
      <span aria-live="polite" className="sr-only">
        {`Eri says: ${line}`}
      </span>
      <button
        aria-label="Say hi to Eri"
        className="relative order-1 block h-28 w-28 shrink-0 rounded-3xl focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-[var(--focus)] lg:order-2 lg:mt-6 lg:h-56 lg:w-56"
        onClick={() => {
          setExtra((e) => e + 1);
          setHops((h) => h + 1);
        }}
        type="button"
      >
        <motion.span
          animate={hops === 0 || reduced ? { y: 0 } : { y: [0, -12, 0] }}
          className="relative block h-full w-full"
          initial={false}
          key={hops}
          transition={{ duration: 0.45, ease: "easeOut" }}
        >
          <motion.span className="block h-full w-full" style={{ rotate, x, y }}>
            {(["eri-think", "eri-point"] as const).map((id) => (
              <img
                alt=""
                className={`absolute inset-0 h-full w-full transition-[opacity,scale] duration-200 ${
                  id === pose ? "eri-bob opacity-100" : "scale-90 opacity-0"
                }`}
                height={STICKER_ART[id].height}
                key={id}
                loading="lazy"
                sizes="224px"
                src={STICKER_ART[id].src}
                srcSet={STICKER_ART[id].webpSrcset}
                width={STICKER_ART[id].width}
              />
            ))}
          </motion.span>
        </motion.span>
      </button>
    </div>
  );
}

export function Faq() {
  const [expanded, setExpanded] = useState<Set<string | number>>(new Set());
  const [lastOpened, setLastOpened] = useState<number | null>(null);

  return (
    <section aria-labelledby="faq-title" className="l-section l-gridlines relative" id="faq">
      <div className="l-container relative">
        <RiseText
          as="h2"
          className="t-title"
          id="faq-title"
          label="Questions, answered"
          words={["Questions,", { text: "answered", className: "t-peel" }]}
        />
        <div className="l-grid mt-[clamp(40px,6vw,96px)] gap-y-10">
          <div className="col-span-12 lg:col-span-4">
            <div className="lg:sticky lg:top-32">
              <EriStage key={String(lastOpened)} openIndex={lastOpened} />
            </div>
          </div>
          <Accordion
            className="col-span-12 lg:col-span-8"
            expandedKeys={expanded}
            onExpandedChange={(keys) => {
              const next = new Set(keys);
              const added = [...next].find((k) => !expanded.has(k));
              if (added !== undefined) {
                setLastOpened(ITEMS.findIndex((item) => item.question === added));
              } else if (next.size === 0) {
                setLastOpened(null);
              } else if (lastOpened !== null && !next.has(ITEMS[lastOpened]?.question ?? "")) {
                const remaining = [...next].at(-1);
                setLastOpened(ITEMS.findIndex((item) => item.question === remaining));
              }
              setExpanded(next);
            }}
            variant="surface"
          >
            {ITEMS.map((item) => (
              <Accordion.Item id={item.question} key={item.question}>
                <Accordion.Heading>
                  <Accordion.Trigger className="font-display py-5 text-[clamp(1.25rem,1rem+0.9vw,1.75rem)] leading-tight font-bold">
                    {item.question}
                    <Accordion.Indicator />
                  </Accordion.Trigger>
                </Accordion.Heading>
                <Accordion.Panel>
                  <Accordion.Body className="text-body-l max-w-[60ch] pb-6">
                    {item.answer}
                  </Accordion.Body>
                </Accordion.Panel>
              </Accordion.Item>
            ))}
          </Accordion>
        </div>
      </div>
    </section>
  );
}
