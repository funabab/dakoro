import {
  Button,
  Description,
  Dropdown,
  Label,
  NumberField,
  Popover,
  Slider,
  ToggleButton,
  ToggleButtonGroup,
} from "@heroui/react";
import { ArrowDown01Icon, Timer02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { useLayoutEffect, useRef } from "react";
import { InfoTip, type InfoTipContent } from "../InfoTip";
import { MIN_MINUTES, SETUP_TIPS, sliderSteps } from "./setup";

type Options<Key extends string> = Record<
  Key,
  { label: string; hint: string; icon: IconSvgElement }
>;

/** A chip in the composer's bar that opens a short menu of choices. */
export function ChoiceChip<Key extends string>({
  label,
  options,
  value,
  tip,
  onChange,
}: {
  /** What is being chosen, e.g. "Where". */
  label: string;
  options: Options<Key>;
  value: Key;
  /** A short explanation inside the menu, beside its heading. */
  tip?: InfoTipContent;
  onChange: (value: Key) => void;
}) {
  const current = options[value];
  return (
    <Dropdown>
      <Button
        aria-label={`${label}: ${current.label}`}
        className="setup-chip"
        size="sm"
        variant="tertiary"
      >
        <HugeiconsIcon icon={current.icon} size={16} strokeWidth={1.9} />
        <span>{current.label}</span>
        <HugeiconsIcon className="setup-chip__more" icon={ArrowDown01Icon} size={14} />
      </Button>
      <Dropdown.Popover placement="bottom start">
        {tip ? (
          <p className="setup-head info-line">
            <span>{label}</span>
            <InfoTip content={tip} label={label} />
          </p>
        ) : null}
        <Dropdown.Menu
          aria-label={label}
          disallowEmptySelection
          onSelectionChange={(keys) => {
            const next = [...keys][0];
            if (next) onChange(String(next) as Key);
          }}
          selectedKeys={[value]}
          selectionMode="single"
        >
          {(Object.keys(options) as Key[]).map((key) => (
            <Dropdown.Item id={key} key={key} textValue={options[key].label}>
              <HugeiconsIcon icon={options[key].icon} size={18} strokeWidth={1.8} />
              <div className="setup-chip__option">
                <Label>{options[key].label}</Label>
                <Description>{options[key].hint}</Description>
              </div>
              <Dropdown.ItemIndicator />
            </Dropdown.Item>
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}

/** The same choice as a row of buttons, for the tray. */
export function ChoiceRow<Key extends string>({
  label,
  options,
  value,
  onChange,
  isDisabled = false,
}: {
  label: string;
  options: Options<Key>;
  value: Key;
  onChange: (value: Key) => void;
  /** The choice doesn't apply right now: kept in place, dimmed. */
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
      {(Object.keys(options) as Key[]).map((key) => (
        <ToggleButton id={key} key={key} size="sm">
          <HugeiconsIcon icon={options[key].icon} size={16} strokeWidth={1.9} />
          {options[key].label}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}

/**
 * How long (PRD 9.4): a slider over the fixed steps plus a minutes input
 * that goes up to the developers' maximum. The slider tops out at 60, so
 * it doesn't encourage longer sessions.
 */
export function DurationPicker({
  minutes,
  maxMinutes,
  onChange,
}: {
  minutes: number;
  maxMinutes: number;
  onChange: (minutes: number) => void;
}) {
  const steps = sliderSteps(maxMinutes);
  const nearest = steps.reduce(
    (best, step, index) =>
      Math.abs(step - minutes) < Math.abs((steps[best] ?? 0) - minutes) ? index : best,
    0,
  );
  // The slider runs over step indices so its stops are evenly spaced, and
  // React Aria would announce the index. Say the minutes instead.
  const thumb = useRef<HTMLInputElement>(null);
  const spoken = `${steps[nearest] ?? minutes} minutes`;
  useLayoutEffect(() => {
    thumb.current?.setAttribute("aria-valuetext", spoken);
  });
  return (
    <div className="setup-time">
      <div className="setup-time__slider">
        <Slider
          aria-label="How long"
          maxValue={steps.length - 1}
          minValue={0}
          onChange={(index) => onChange(steps[index as number] ?? minutes)}
          step={1}
          value={nearest}
        >
          <Slider.Track>
            <Slider.Fill />
            <Slider.Thumb inputRef={thumb} />
          </Slider.Track>
        </Slider>
        <ol aria-hidden="true" className="setup-time__steps">
          {steps.map((step) => (
            <li data-on={step === minutes || undefined} key={step}>
              {step}
            </li>
          ))}
        </ol>
      </div>
      <NumberField
        aria-label="Minutes"
        className="setup-time__field"
        maxValue={maxMinutes}
        minValue={MIN_MINUTES}
        onChange={(value) => {
          if (Number.isFinite(value)) onChange(value);
        }}
        step={5}
        value={minutes}
      >
        <NumberField.Group>
          <NumberField.DecrementButton />
          <NumberField.Input />
          <NumberField.IncrementButton />
        </NumberField.Group>
      </NumberField>
      <span aria-hidden="true" className="setup-time__unit">
        min
      </span>
    </div>
  );
}

/** The duration as a chip that opens the picker. */
export function DurationChip(props: {
  minutes: number;
  maxMinutes: number;
  onChange: (minutes: number) => void;
}) {
  return (
    <Popover>
      <Button
        aria-label={`How long: ${props.minutes} minutes`}
        className="setup-chip"
        size="sm"
        variant="tertiary"
      >
        <HugeiconsIcon icon={Timer02Icon} size={16} strokeWidth={1.9} />
        <span>{props.minutes} min</span>
        <HugeiconsIcon className="setup-chip__more" icon={ArrowDown01Icon} size={14} />
      </Button>
      <Popover.Content className="setup-pop" placement="bottom start">
        <Popover.Dialog aria-label="How long">
          <p className="setup-head info-line">
            <span>How long</span>
            <InfoTip content={SETUP_TIPS.minutes} label="How long" />
          </p>
          <DurationPicker {...props} />
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}
