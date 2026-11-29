import { Button, Input, Spinner, Tag, TagGroup } from "@heroui/react";
import { Add01Icon, ViewIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState } from "react";
import { InfoTip } from "../shell/InfoTip";
import { TIPS } from "../shell/tips";

/**
 * The "Watching for" line (PRD 9.4): the key names Dakoro prepared from
 * the goal, quiet and editable in place. Removing a name or adding one is
 * all the editing there is; clearing them all prepares them again.
 */
export function WatchingLine({
  names,
  preparing,
  onChange,
}: {
  names: readonly string[];
  /** The goal changed and new names are on their way. */
  preparing: boolean;
  onChange: (names: string[]) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");

  function add() {
    const name = draft.trim().toLowerCase();
    if (name && !names.includes(name)) onChange([...names, name]);
    setDraft("");
    setAdding(false);
  }

  return (
    <div className="watch" data-preparing={preparing || undefined}>
      <span className="watch__label" id="watch-label">
        <HugeiconsIcon aria-hidden="true" icon={ViewIcon} size={16} strokeWidth={1.8} />
        Watching for
      </span>
      <InfoTip about="Watching for">{TIPS.watching}</InfoTip>
      <TagGroup
        aria-labelledby="watch-label"
        onRemove={(keys) => onChange(names.filter((name) => !keys.has(name)))}
        size="sm"
      >
        <TagGroup.List className="watch__names">
          {names.map((name) => (
            <Tag id={name} key={name} textValue={name}>
              {name}
              <Tag.RemoveButton />
            </Tag>
          ))}
        </TagGroup.List>
      </TagGroup>
      {preparing ? <Spinner color="current" size="sm" /> : null}
      {adding ? (
        <Input
          aria-label="Add something to watch for"
          autoFocus
          className="watch__input"
          onBlur={add}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              event.stopPropagation();
              add();
            }
            if (event.key === "Escape") {
              setDraft("");
              setAdding(false);
            }
          }}
          value={draft}
        />
      ) : (
        <Button
          aria-label="Add something to watch for"
          className="watch__add"
          isIconOnly
          onPress={() => setAdding(true)}
          size="sm"
          variant="ghost"
        >
          <HugeiconsIcon icon={Add01Icon} size={14} strokeWidth={2.2} />
        </Button>
      )}
    </div>
  );
}
