import { Switch, ToggleButton, ToggleButtonGroup } from "@heroui/react";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import type { ReactNode } from "react";
import { InfoTip } from "../shell/InfoTip";
import type { Tip } from "../shell/tips";

/** A titled group of settings: one tinted panel, one row per setting. */
export function SettingGroup({
  id,
  title,
  icon,
  children,
}: {
  id: string;
  title: string;
  icon: IconSvgElement;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={`set-${id}`} className="set-group" id={id}>
      <h2 className="set-group__title" id={`set-${id}`} tabIndex={-1}>
        <HugeiconsIcon aria-hidden="true" icon={icon} size={20} strokeWidth={1.9} />
        {title}
      </h2>
      <div className="set-group__rows">{children}</div>
    </section>
  );
}

/**
 * One setting: its name, at most one quiet line under it, and its control
 * on the right. `wide` controls (the duration picker) drop under the name
 * on narrow screens. `off` dims a setting that doesn't apply right now;
 * it keeps its place.
 */
export function SettingRow({
  label,
  hint,
  children,
  wide = false,
  off = false,
  labelId,
  tip,
  about,
}: {
  /** Words for the (i) after the name, where the name alone is unclear. */
  tip?: Tip;
  /** The name as plain text, when `label` isn't a string. */
  about?: string;
  label: ReactNode;
  hint?: ReactNode;
  children?: ReactNode;
  wide?: boolean;
  off?: boolean;
  /** For controls that take `aria-labelledby`. */
  labelId?: string;
}) {
  return (
    <div className="set-row" data-off={off || undefined} data-wide={wide || undefined}>
      <div className="set-row__text">
        <span className="set-row__label">
          <span id={labelId}>{label}</span>
          {tip ? <InfoTip about={about ?? String(label)}>{tip}</InfoTip> : null}
        </span>
        {hint ? <span className="set-row__hint">{hint}</span> : null}
      </div>
      {children ? <div className="set-row__control">{children}</div> : null}
    </div>
  );
}

/** An on/off setting. The row's name is its label. */
export function Toggle({
  label,
  value,
  onChange,
  isDisabled,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
  isDisabled?: boolean;
}) {
  return (
    <Switch aria-label={label} isDisabled={isDisabled} isSelected={value} onChange={onChange}>
      <Switch.Content>
        <Switch.Control>
          <Switch.Thumb />
        </Switch.Control>
      </Switch.Content>
    </Switch>
  );
}

/** A choice between two or three named options, all visible. */
export function Segmented<Key extends string>({
  label,
  options,
  value,
  onChange,
  isDisabled,
}: {
  label: string;
  options: readonly { id: Key; label: string; icon?: IconSvgElement }[];
  value: Key;
  onChange: (value: Key) => void;
  isDisabled?: boolean;
}) {
  return (
    <ToggleButtonGroup
      aria-label={label}
      className="setup-row__choices"
      disallowEmptySelection
      isDisabled={isDisabled}
      onSelectionChange={(keys) => {
        const next = [...keys][0];
        if (next) onChange(String(next) as Key);
      }}
      selectedKeys={[value]}
      selectionMode="single"
    >
      {options.map((option) => (
        <ToggleButton id={option.id} key={option.id} size="sm">
          {option.icon ? <HugeiconsIcon icon={option.icon} size={16} strokeWidth={1.9} /> : null}
          {option.label}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
