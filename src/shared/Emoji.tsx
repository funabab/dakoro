import { useReducedMotion } from "../design-system/motion";

export type EmojiName = "calm" | "curious" | "thinking" | "talking" | "fire";

/**
 * Self-hosted Noto emoji (see TECH-STACK 4). Animated Noto Animated Emoji
 * (CC BY 4.0) by default, static Noto Emoji SVG (Apache 2.0) under
 * prefers-reduced-motion or the account's "Reduce motion: Always" setting
 * (PRD 9.15). Files live in `public/emoji/`.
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
  const files = EMOJI_FILES[name];
  const decorative = label === undefined;
  // The account's setting is only known in the browser; the system
  // preference is handled by the `<source>` below, which the browser reads
  // before the first paint, so the prerendered HTML is already correct.
  const reduced = useReducedMotion();
  return (
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcSet={files.static} />
      <img
        alt={label ?? ""}
        aria-hidden={decorative ? "true" : undefined}
        className={className}
        height={size}
        src={reduced ? files.static : files.animated}
        width={size}
      />
    </picture>
  );
}
