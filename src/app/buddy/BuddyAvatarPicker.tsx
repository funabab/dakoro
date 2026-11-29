import { ListBox, ToggleButton, ToggleButtonGroup } from "@heroui/react";
import { type UIEvent, useState } from "react";
import { STICKER_ART } from "../../landing/sticker-art";
import {
  BUDDY_STYLES,
  type BuddyAvatarChoice,
  type BuddyStyleId,
  drawAvatar,
  seedAt,
  useBuddyStyle,
} from "./avatar";

/** Characters added each time the scroll nears its end. */
const PAGE = 36;
const ERI = STICKER_ART["eri-wave"];

/**
 * The picker for Buddy's avatar (PRD 9.1 step 5, and later Settings):
 * Eri first, always, then an endless scroll of characters in the chosen
 * DiceBear style. The styles are switched with their own faces instead of
 * words. The scroll area has a fixed height, so switching style or
 * loading more moves nothing around it.
 */
export function BuddyAvatarPicker({
  value,
  onChange,
}: {
  value: BuddyAvatarChoice;
  onChange: (avatar: BuddyAvatarChoice) => void;
}) {
  const [styleId, setStyleId] = useState<BuddyStyleId>(
    value.kind === "dicebear" ? value.style : BUDDY_STYLES[0].id,
  );
  const [count, setCount] = useState(PAGE);
  const style = useBuddyStyle(styleId);
  const seeds = Array.from({ length: count }, (_, index) => seedAt(styleId, index));
  const selected = value.kind === "eri" ? "eri" : value.style === styleId ? value.seed : undefined;

  function more(event: UIEvent<HTMLElement>) {
    const box = event.currentTarget;
    if (box.scrollTop + box.clientHeight > box.scrollHeight - 160) setCount((n) => n + PAGE);
  }

  return (
    <div className="buddy-pick">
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
        {BUDDY_STYLES.map((item) => (
          <ToggleButton aria-label={item.label} id={item.id} isIconOnly key={item.id}>
            <StyleFace face={item.face} id={item.id} />
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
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
            src={ERI.src}
            srcSet={ERI.webpSrcset}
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

/** A style shown by its first character. */
function StyleFace({ id, face }: { id: BuddyStyleId; face: number }) {
  const style = useBuddyStyle(id);
  return style ? (
    <img
      alt=""
      className="buddy-pick__face"
      draggable={false}
      src={drawAvatar(style, id, seedAt(id, face))}
    />
  ) : null;
}
