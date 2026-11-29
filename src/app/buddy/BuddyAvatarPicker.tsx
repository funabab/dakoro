import { ListBox, ToggleButton, ToggleButtonGroup } from "@heroui/react";
import { type UIEvent, useEffect, useMemo, useRef, useState } from "react";
import { showCreditOnlyAvatarStyles } from "~/config/runtime";
import { ERI_ART } from "../eri-art";
import {
  BUDDY_STYLES,
  type BuddyAvatarChoice,
  type BuddyStyleId,
  drawAvatar,
  seedAt,
  styleFace,
  useBuddyStyle,
} from "./avatar";

/** Characters added each time the scroll nears its end. */
const PAGE = 36;
const ERI = ERI_ART["eri-head-calm"];

/**
 * The picker for Buddy's avatar (PRD 9.1 step 5, and later Settings):
 * Eri first, always, then an endless scroll of characters in the chosen
 * DiceBear style. The styles are switched with their own faces instead of
 * words, in one row that scrolls sideways; only the chosen style's data is
 * loaded. The scroll area has a fixed height, so switching style or
 * loading more moves nothing around it.
 */
export function BuddyAvatarPicker({
  value,
  onChange,
  allowCreditStyles = showCreditOnlyAvatarStyles,
}: {
  value: BuddyAvatarChoice;
  onChange: (avatar: BuddyAvatarChoice) => void;
  /**
   * Whether the styles that need a credit (CC BY 4.0) are offered. Production
   * leaves them out until the credits page exists (TECH-STACK 4); development
   * shows them, and a test can pin either list.
   */
  allowCreditStyles?: boolean;
}) {
  const styles = useMemo(
    () => BUDDY_STYLES.filter((item) => allowCreditStyles || !item.credit),
    [allowCreditStyles],
  );
  const [styleId, setStyleId] = useState<BuddyStyleId>(() => {
    if (value.kind === "dicebear" && styles.some((item) => item.id === value.style)) {
      return value.style;
    }
    return styles[0]?.id ?? BUDDY_STYLES[0].id;
  });
  const [count, setCount] = useState(PAGE);
  const style = useBuddyStyle(styleId);
  const seeds = Array.from({ length: count }, (_, index) => seedAt(styleId, index));
  const selected = value.kind === "eri" ? "eri" : value.style === styleId ? value.seed : undefined;

  function more(event: UIEvent<HTMLElement>) {
    const box = event.currentTarget;
    if (box.scrollTop + box.clientHeight > box.scrollHeight - 160) setCount((n) => n + PAGE);
  }

  const rail = useStyleRail(styleId);

  return (
    <div className="buddy-pick">
      <div className="buddy-pick__rail" ref={rail}>
        <ToggleButtonGroup
          aria-label="Character style"
          className="buddy-pick__styles"
          disallowEmptySelection
          onSelectionChange={(keys) => {
            const next = [...keys][0];
            if (!next) return;
            setStyleId(String(next) as BuddyStyleId);
            setCount(PAGE);
          }}
          selectedKeys={[styleId]}
          selectionMode="single"
        >
          {styles.map((item) => (
            <ToggleButton
              aria-label={item.label}
              data-style={item.id}
              id={item.id}
              isIconOnly
              key={item.id}
            >
              <img alt="" className="buddy-pick__face" draggable={false} src={styleFace(item.id)} />
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      </div>
      <ListBox
        aria-label="Buddy's avatar"
        className="buddy-pick__grid"
        disallowEmptySelection
        key={styleId}
        layout="grid"
        onScroll={more}
        onSelectionChange={(keys) => {
          if (keys === "all") return;
          const next = [...keys][0];
          if (next === undefined) return;
          onChange(
            next === "eri"
              ? { kind: "eri" }
              : { kind: "dicebear", style: styleId, seed: String(next) },
          );
        }}
        selectedKeys={selected ? [selected] : []}
        selectionMode="single"
      >
        <ListBox.Item
          aria-label="Eri"
          className="buddy-pick__item"
          data-kind="eri"
          id="eri"
          textValue="Eri"
        >
          <img
            alt=""
            className="buddy-pick__art"
            draggable={false}
            sizes="72px"
            src={ERI.src}
            srcSet={ERI.avifSrcset}
          />
        </ListBox.Item>
        {seeds.map((seed, index) => (
          <ListBox.Item
            aria-label={`Character ${index + 1}`}
            className="buddy-pick__item"
            id={seed}
            key={seed}
            textValue={`Character ${index + 1}`}
          >
            {style ? (
              <img
                alt=""
                className="buddy-pick__art"
                draggable={false}
                loading="lazy"
                src={drawAvatar(style, styleId, seed)}
              />
            ) : null}
          </ListBox.Item>
        ))}
      </ListBox>
    </div>
  );
}

/**
 * The row of styles: keeps the chosen style in view with room for its
 * neighbours, and lets a mouse wheel move the row sideways, since most
 * mice cannot scroll that way.
 */
function useStyleRail(styleId: BuddyStyleId) {
  const rail = useRef<HTMLDivElement>(null);
  const shown = useRef(false);

  useEffect(() => {
    const box = rail.current;
    const chosen = box?.querySelector<HTMLElement>(`[data-style="${styleId}"]`);
    if (!box || !chosen) return;
    const room = chosen.offsetWidth;
    const from = box.getBoundingClientRect();
    const at = chosen.getBoundingClientRect();
    const before = at.left - room - from.left;
    const after = at.right + room - from.right;
    const move = before < 0 ? before : Math.max(after, 0);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (move) box.scrollBy({ left: move, behavior: shown.current && !calm ? "smooth" : "instant" });
    shown.current = true;
  }, [styleId]);

  useEffect(() => {
    const box = rail.current;
    if (!box) return;
    function wheel(event: WheelEvent) {
      if (!box || event.ctrlKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      const end = box.scrollWidth - box.clientWidth;
      const next = Math.min(end, Math.max(0, box.scrollLeft + event.deltaY));
      if (next === box.scrollLeft) return;
      event.preventDefault();
      box.scrollLeft = next;
    }
    box.addEventListener("wheel", wheel, { passive: false });
    return () => box.removeEventListener("wheel", wheel);
  }, []);

  return rail;
}
