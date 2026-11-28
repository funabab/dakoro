import { Accordion } from "@heroui/react";
import { STICKER_ART } from "../landing/sticker-art";

const ITEMS = [
  {
    question: "What's a body double?",
    answer:
      "Someone who works beside you while you do a task. Lots of people, especially people with ADHD, find it easier to start and keep going when they're not alone. Buddy is a body double that's always free.",
  },
  {
    question: "Does Buddy replace a real body double?",
    answer:
      "No. Working beside a real person is better, and we won't pretend otherwise. Buddy is for the times that's hard to arrange: no booking, no waiting for someone to be free. Open it and start.",
  },
  {
    question: "Does Buddy see my screen?",
    answer:
      "Only while you share it for an on-screen session, and only on your computer. Chrome's built-in AI reads it there. Screenshots are never uploaded or saved.",
  },
  {
    question: "What leaves my computer?",
    answer:
      "At the end of an on-screen session, a short text note of what Buddy saw goes to Google's Gemini to decide whether you finished. It isn't stored. Dakoro keeps only the result and a one-line summary.",
  },
  {
    question: "Will Buddy nag me?",
    answer:
      "No. It speaks at the start and the end. In between it nudges only when it's confident you've drifted, and you choose how watchful it is.",
  },
  {
    question: "What if Buddy gets it wrong?",
    answer:
      "Tell it. If Buddy thinks you didn't finish and you did, one tap marks the session done.",
  },
  {
    question: "What do I need?",
    answer:
      "Chrome on a laptop or desktop. The first time, Dakoro downloads Chrome's on-device AI (a few gigabytes) and Buddy's voice (about 66 MB).",
  },
  {
    question: "Can I use it on my phone?",
    answer:
      "You can read this page on any device. Sessions run in Chrome on a computer, because that's where the on-device AI lives.",
  },
  {
    question: "Does it cost anything?",
    answer: "No. Dakoro is free, and it stays free for as long as it runs.",
  },
] as const;

export function Faq() {
  const sticker = STICKER_ART["eri-point"];
  return (
    <section aria-labelledby="faq-title" className="py-20 sm:py-28" id="faq">
      <div className="mx-auto w-full max-w-4xl px-5 sm:px-10">
        <div className="flex items-end justify-between gap-6">
          <h2 className="font-display text-h1 font-bold" id="faq-title">
            Questions, answered
          </h2>
          <img
            alt=""
            className="hidden h-20 w-20 shrink-0 sm:block"
            height={sticker.height}
            loading="lazy"
            src={sticker.src}
            width={sticker.width}
          />
        </div>
        <Accordion className="mt-8" variant="surface">
          {ITEMS.map((item) => (
            <Accordion.Item id={item.question} key={item.question}>
              <Accordion.Heading>
                <Accordion.Trigger>
                  {item.question}
                  <Accordion.Indicator />
                </Accordion.Trigger>
              </Accordion.Heading>
              <Accordion.Panel>
                <Accordion.Body>{item.answer}</Accordion.Body>
              </Accordion.Panel>
            </Accordion.Item>
          ))}
        </Accordion>
      </div>
    </section>
  );
}
