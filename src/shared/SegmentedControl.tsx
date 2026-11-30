import { ToggleButton, ToggleButtonGroup } from "@heroui/react";
import {
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

/**
 * A single-choice filter or setting as one control (owner, 2026-11-29):
 * one track with one outer radius, segments inside it with no borders of
 * their own, and the chosen segment marked by an inset pill that slides to
 * it. It is a HeroUI ToggleButtonGroup with single selection, so it is a
 * radio group to assistive tech and the arrow keys move through it.
 *
 * The pill is one element placed over the chosen segment from its measured
 * position, so segments can be any width. It moves by `translate` and
 * `width` only; it appears in place on first paint, and the move is instant
 * under reduced motion.
 *
 * Use this, or separate chips with a gap between them (`ChoiceRow`). Never
 * buttons that touch while each keeps its own corners.
 */
export function SegmentedControl<Key extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  /** What is being chosen, for assistive tech: "Show". */
  label: string;
  options: readonly { id: Key; label: string }[];
  value: Key;
  onChange: (value: Key) => void;
  className?: string;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ x: number; width: number } | undefined>(undefined);
  const [settled, setSettled] = useState(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measured when the choice or the options change
  useLayoutEffect(() => {
    const box = track.current;
    if (!box) return;
    const measure = () => {
      const chosen = box.querySelector<HTMLElement>(
        '[data-selected="true"], [aria-checked="true"]',
      );
      if (!chosen) return;
      const from = box.getBoundingClientRect();
      const at = chosen.getBoundingClientRect();
      setPill((old) => {
        const next = { x: at.left - from.left, width: at.width };
        return old && old.x === next.x && old.width === next.width ? old : next;
      });
    };
    measure();
    if (typeof ResizeObserver !== "function") return;
    // Fonts arriving or the row resizing change every segment's width.
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [value, options]);

  // The first position is not a move: slide only after it has been painted.
  useLayoutEffect(() => {
    if (!pill || settled) return;
    const frame = requestAnimationFrame(() => setSettled(true));
    return () => cancelAnimationFrame(frame);
  }, [pill, settled]);

  /**
   * A radio group selects as the arrow keys move (WAI-ARIA). HeroUI's
   * ToggleButtonGroup moves focus between the radios but leaves the choice
   * where it was, and React Aria consumes the key on the radio itself. A
   * capture handler on the group runs first: select the radio the key lands
   * on and keep focus there.
   */
  function onKeyDownCapture(event: ReactKeyboardEvent<HTMLDivElement>) {
    const keys = ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "Home", "End"];
    if (!keys.includes(event.key)) return;
    const current = options.findIndex((option) => option.id === value);
    const last = options.length - 1;
    let next = current;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      next = current >= last ? 0 : current + 1;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      next = current <= 0 ? last : current - 1;
    } else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    const option = options[next];
    if (!option || next === current) return;
    event.preventDefault();
    event.stopPropagation();
    onChange(option.id);
    track.current?.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus();
  }

  return (
    <div
      className={className ? `seg ${className}` : "seg"}
      data-settled={settled || undefined}
      onKeyDownCapture={onKeyDownCapture}
      ref={track}
      style={
        pill
          ? ({ "--seg-x": `${pill.x}px`, "--seg-w": `${pill.width}px` } as CSSProperties)
          : undefined
      }
    >
      <span aria-hidden="true" className="seg__pill" data-on={Boolean(pill) || undefined} />
      <ToggleButtonGroup
        aria-label={label}
        disallowEmptySelection
        onSelectionChange={(keys) => {
          const next = [...keys][0];
          if (next) onChange(String(next) as Key);
        }}
        selectedKeys={[value]}
        selectionMode="single"
      >
        {options.map((option) => (
          <ToggleButton id={option.id} key={option.id} size="sm">
            {option.label}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </div>
  );
}
