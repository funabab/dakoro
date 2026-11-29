import { useReducedMotion } from "motion/react";

export type EmojiName = "calm" | "curious" | "thinking" | "talking" | "fire";

/**
 * Self-hosted Noto emoji (see TECH-STACK 4). Animated Noto Animated Emoji
 * (CC BY 4.0) by default, static Noto Emoji SVG (Apache 2.0) under
 * prefers-reduced-motion. Files live in `public/emoji/`.
 */
const EMOJI_FILES: Record<EmojiName, { animated: string; static: string }> = {
  calm: { animated: "/emoji/calm.webp", static: "/emoji/calm.svg" },
  curious: { animated: "/emoji/curious.webp", static: "/emoji/curious.svg" },
  thinking: { animated: "/emoji/thinking.webp", static: "/emoji/thinking.svg" },
  talking: { animated: "/emoji/talking.webp", static: "/emoji/talking.svg" },
  fire: { animated: "/emoji/fire.webp", static: "/emoji/fire.svg" },
};

export function Emoji({
  name,
  size = 24,
  label,
  className,
}: {
  name: EmojiName;
  size?: number;
  /** Accessible name; omit (default) to hide the decorative emoji. */
  label?: string;
  className?: string;
}) {
  const reduceMotion = useReducedMotion();
  const files = EMOJI_FILES[name];
  const src = reduceMotion ? files.static : files.animated;
  if (label === undefined) {
    return (
      <img alt="" aria-hidden="true" className={className} height={size} src={src} width={size} />
    );
  }
  return <img alt={label} className={className} height={size} src={src} width={size} />;
}
