import { motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";

export interface RiseWord {
  readonly text: string;
  /** Optional class for this word (accent colour, etc.). */
  readonly className?: string;
  /** Optional decoration rendered right after the word (stickers). */
  readonly after?: ReactNode;
}

/**
 * Big display copy whose words rise into place, staggered, the first time
 * they scroll into view. Assistive tech reads one plain sentence; the
 * animated words are hidden from it. Reduced motion renders the words in
 * place with no movement.
 */
export function RiseText({
  words,
  label,
  className,
  as: Tag = "p",
  id,
  stagger = 0.06,
  trailing,
}: {
  words: readonly (string | RiseWord)[];
  label: string;
  className?: string;
  as?: "h2" | "h3" | "p";
  id?: string;
  stagger?: number;
  /**
   * Optional interactive content after the words. It renders inside the
   * tag but outside the aria-hidden copy, so it keeps the tag's font-size
   * context (em sizing) without being hidden from assistive tech.
   */
  trailing?: ReactNode;
}) {
  const reduced = useReducedMotion();
  return (
    <Tag className={className} id={id}>
      <span className="sr-only">{label}</span>
      <span aria-hidden="true">
        {words.map((w, i) => {
          const word = typeof w === "string" ? { text: w } : w;
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: static copy; words may repeat.
            <span className="inline-block whitespace-nowrap" key={i}>
              <span className="-mb-[0.14em] inline-block overflow-clip pt-[0.04em] pb-[0.14em] align-bottom">
                <motion.span
                  className={`inline-block ${word.className ?? ""}`}
                  initial={reduced ? false : { y: "110%", rotate: 4 }}
                  transition={{
                    delay: i * stagger,
                    type: "spring",
                    stiffness: 260,
                    damping: 24,
                  }}
                  viewport={{ once: true, margin: "0px 0px -12% 0px" }}
                  whileInView={{ y: "0%", rotate: 0 }}
                >
                  {word.text.replaceAll("'", "\u2019")}
                </motion.span>
              </span>
              {word.after}
              {i < words.length - 1 ? "\u00a0" : null}
            </span>
          );
        })}
      </span>
      {trailing}
    </Tag>
  );
}
