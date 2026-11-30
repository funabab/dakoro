import { Button, Label, NumberField, Slider } from "@heroui/react";
import { useState } from "react";
import { SESSION_TIPS } from "../tips";
import { ActionRow } from "./Actions";

/** The duration picker's steps (PRD 9.4). */
const STEPS = [5, 10, 15, 25, 30, 45, 60] as const;

/**
 * Reached its end time and not completed (PRD 9.7): Extend or End. The
 * picker is the duration picker again, limited to the time left under the
 * session cap. The slider moves over the duration steps; the number field
 * takes any whole minute from 1, so PRD 9.7's two-minute extension is
 * possible. Only End is offered once the cap leaves no room.
 */
export function ExtendActions({
  defaultMinutes,
  maxMinutes,
  onExtend,
  onEnd,
}: {
  /** The user's extension setting. */
  defaultMinutes: number;
  /** Time left under the session cap. */
  maxMinutes: number;
  onExtend?: (minutes: number) => void;
  onEnd?: () => void;
}) {
  const steps = STEPS.filter((step) => step <= maxMinutes);
  const [minutes, setMinutes] = useState(Math.max(1, Math.min(defaultMinutes, maxMinutes)));
  if (maxMinutes < 1) {
    return (
      <ActionRow about="the session limit" tip={SESSION_TIPS.cap}>
        <Button onPress={onEnd} size="lg" variant="primary">
          End
        </Button>
      </ActionRow>
    );
  }
  // The slider moves over the steps, when there is more than one to move
  // between; the box takes any whole minute.
  const nearest = steps.reduce(
    (best, step, index) =>
      Math.abs(step - minutes) < Math.abs((steps[best] ?? 0) - minutes) ? index : best,
    0,
  );
  return (
    <div className="ses-extend">
      <div className="ses-extend__picker" data-compact={steps.length < 2 || undefined}>
        {steps.length > 1 ? (
          <Slider
            className="ses-extend__slider"
            maxValue={steps.length - 1}
            minValue={0}
            onChange={(index) => setMinutes(steps[Number(index)] ?? minutes)}
            step={1}
            value={nearest}
          >
            <Label className="sr-only">How much longer</Label>
            <Slider.Track>
              <Slider.Fill />
              <Slider.Thumb />
            </Slider.Track>
          </Slider>
        ) : null}
        <NumberField
          aria-label="Minutes"
          className="ses-extend__minutes"
          formatOptions={{ style: "unit", unit: "minute", unitDisplay: "short" }}
          maxValue={maxMinutes}
          minValue={1}
          onChange={(value) => setMinutes(Number.isFinite(value) ? value : minutes)}
          value={minutes}
        >
          <NumberField.Group>
            <NumberField.Input />
          </NumberField.Group>
        </NumberField>
      </div>
      <ActionRow about="Extend and End" tip={SESSION_TIPS.extend}>
        <Button
          onPress={() => onExtend?.(Math.min(maxMinutes, Math.max(1, Math.round(minutes))))}
          size="lg"
          variant="primary"
        >
          Extend
        </Button>
        <Button onPress={onEnd} size="lg" variant="secondary">
          End
        </Button>
      </ActionRow>
    </div>
  );
}
