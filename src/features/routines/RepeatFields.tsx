import {
  Calendar,
  DateField,
  DatePicker,
  NumberField,
  TimeField,
  ToggleButton,
  ToggleButtonGroup,
} from "@heroui/react";
import { RepeatIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { parseDate, parseTime } from "@internationalized/date";
import {
  ALL_DAYS,
  applyPreset,
  describeSchedule,
  monthChoices,
  PRESET_LABELS,
  PRESETS,
  type Preset,
  presetOf,
  type RepeatUnit,
  type Schedule,
  shownDays,
  type Weekday,
  withDays,
  yearDate,
} from "~/lib/routines/schedule";
import { InfoTip } from "../../shared/InfoTip";
import { ROUTINE_TIPS } from "./tips";

const DAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"] as const;
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const UNITS: Record<RepeatUnit, [one: string, many: string]> = {
  day: ["day", "days"],
  week: ["week", "weeks"],
  month: ["month", "months"],
  year: ["year", "years"],
};

function DateInput({
  label,
  value,
  min,
  onChange,
}: {
  label: string;
  value: string;
  min?: string;
  onChange: (iso: string) => void;
}) {
  return (
    <DatePicker
      aria-label={label}
      className="repeat__date"
      minValue={min ? parseDate(min) : undefined}
      onChange={(date) => {
        if (date) onChange(date.toString());
      }}
      value={parseDate(value)}
    >
      <DateField.Group>
        <DateField.Input>{(segment) => <DateField.Segment segment={segment} />}</DateField.Input>
        <DateField.Suffix>
          <DatePicker.Trigger aria-label={`${label}: open the calendar`}>
            <DatePicker.TriggerIndicator />
          </DatePicker.Trigger>
        </DateField.Suffix>
      </DateField.Group>
      <DatePicker.Popover>
        <Calendar aria-label={label}>
          <Calendar.Header>
            <Calendar.NavButton slot="previous" />
            <Calendar.Heading />
            <Calendar.NavButton slot="next" />
          </Calendar.Header>
          <Calendar.Grid>
            <Calendar.GridHeader>
              {(day) => <Calendar.HeaderCell>{day}</Calendar.HeaderCell>}
            </Calendar.GridHeader>
            <Calendar.GridBody>{(date) => <Calendar.Cell date={date} />}</Calendar.GridBody>
          </Calendar.Grid>
        </Calendar>
      </DatePicker.Popover>
    </DatePicker>
  );
}

/**
 * When a routine repeats (PRD 9.11), with a calendar event's flexibility
 * and none of its dialogs: five rows that are always there, each a fixed
 * height, so choosing never opens a second window or moves the form.
 * The quick choices (Daily, Weekdays…) only fill the rows in; "every 2"
 * or other days are the same rows, edited. The line under them says the
 * schedule back in words, and turns into the one error there can be.
 */
export function RepeatFields({
  schedule,
  earliest,
  onChange,
}: {
  schedule: Schedule;
  /**
   * The first day the picker allows. Today for a new routine; an edited
   * routine whose first day has passed keeps that day selectable.
   */
  earliest: string;
  onChange: (schedule: Schedule) => void;
}) {
  const set = (change: Partial<Schedule>) => onChange({ ...schedule, ...change });
  const preset = presetOf(schedule);
  const { unit, every, end } = schedule;
  const months = monthChoices(schedule.start);
  const endsBeforeStart = end.kind === "on" && end.date < schedule.start;
  // "Every 3 days" has no weekdays to choose: the count runs from the first day.
  const weekdays = unit === "week" || (unit === "day" && every === 1);

  return (
    <div className="repeat">
      <div className="setup-row">
        <span className="setup-row__label info-line">
          <span>Starts</span>
          <InfoTip content={ROUTINE_TIPS.starts} label="Starts" />
        </span>
        <div className="repeat__pair">
          <DateInput
            label="First day"
            min={earliest}
            onChange={(start) => set({ start })}
            value={schedule.start}
          />
          <TimeField
            aria-label="Start time"
            className="repeat__time"
            hourCycle={24}
            shouldForceLeadingZeros
            onChange={(time) => {
              if (time) set({ time: time.toString().slice(0, 5) });
            }}
            value={parseTime(schedule.time)}
          >
            <TimeField.Group>
              <TimeField.Input>
                {(segment) => <TimeField.Segment segment={segment} />}
              </TimeField.Input>
            </TimeField.Group>
          </TimeField>
        </div>
      </div>

      <div className="setup-row">
        <span className="setup-row__label info-line">
          <span>Repeats</span>
          <InfoTip content={ROUTINE_TIPS.repeats} label="Repeats" />
        </span>
        <ToggleButtonGroup
          aria-label="Repeats"
          className="setup-row__choices"
          onSelectionChange={(keys) => {
            const next = [...keys][0];
            if (next) onChange(applyPreset(schedule, String(next) as Preset));
          }}
          selectedKeys={preset ? [preset] : []}
          selectionMode="single"
        >
          {PRESETS.map((id) => (
            <ToggleButton id={id} key={id} size="sm">
              {PRESET_LABELS[id]}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      </div>

      <div className="setup-row">
        <span className="setup-row__label">Every</span>
        <div className="repeat__pair">
          <NumberField
            aria-label={`Every how many ${UNITS[unit][1]}`}
            className="repeat__count"
            maxValue={99}
            minValue={1}
            onChange={(value) => {
              if (!Number.isFinite(value)) return;
              // Every day is also every weekday; "every 2 days" is not.
              set({ every: value, days: unit === "day" ? ALL_DAYS : schedule.days });
            }}
            value={every}
          >
            <NumberField.Group>
              <NumberField.DecrementButton />
              <NumberField.Input />
              <NumberField.IncrementButton />
            </NumberField.Group>
          </NumberField>
          <span className="repeat__unit">{UNITS[unit][every === 1 ? 0 : 1]}</span>
        </div>
      </div>

      <div className="setup-row">
        <span className="setup-row__label">On</span>
        {weekdays ? (
          <ToggleButtonGroup
            aria-label="Days of the week"
            className="repeat__days"
            disallowEmptySelection
            onSelectionChange={(keys) =>
              onChange(
                withDays(
                  schedule,
                  [...keys].map((key) => Number(key) as Weekday),
                ),
              )
            }
            selectedKeys={shownDays(schedule).map(String)}
            selectionMode="multiple"
          >
            {DAY_LETTERS.map((letter, day) => (
              <ToggleButton
                aria-label={DAY_NAMES[day]}
                id={String(day)}
                isIconOnly
                key={DAY_NAMES[day]}
                size="sm"
              >
                {letter}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        ) : unit === "month" ? (
          <ToggleButtonGroup
            aria-label="Day of the month"
            className="setup-row__choices"
            disallowEmptySelection
            onSelectionChange={(keys) => {
              const next = [...keys][0];
              if (next) set({ monthBy: String(next) as Schedule["monthBy"] });
            }}
            selectedKeys={[schedule.monthBy]}
            selectionMode="single"
          >
            <ToggleButton id="date" size="sm">
              {months.date}
            </ToggleButton>
            <ToggleButton id="weekday" size="sm">
              {months.weekday}
            </ToggleButton>
          </ToggleButtonGroup>
        ) : (
          <span className="repeat__fixed">
            {unit === "year" ? yearDate(schedule.start) : "Counted from the first day"}
          </span>
        )}
      </div>

      <div className="setup-row">
        <span className="setup-row__label info-line">
          <span>Ends</span>
          <InfoTip content={ROUTINE_TIPS.ends} label="Ends" />
        </span>
        <div className="repeat__pair repeat__ends">
          <ToggleButtonGroup
            aria-label="Ends"
            className="setup-row__choices"
            disallowEmptySelection
            onSelectionChange={(keys) => {
              const next = [...keys][0];
              if (next === "never") set({ end: { kind: "never" } });
              if (next === "on") set({ end: { kind: "on", date: threeMonthsOn(schedule.start) } });
              if (next === "after") set({ end: { kind: "after", count: 10 } });
            }}
            selectedKeys={[end.kind]}
            selectionMode="single"
          >
            <ToggleButton id="never" size="sm">
              Never
            </ToggleButton>
            <ToggleButton id="on" size="sm">
              On
            </ToggleButton>
            <ToggleButton id="after" size="sm">
              After
            </ToggleButton>
          </ToggleButtonGroup>
          {end.kind === "on" ? (
            <DateInput
              label="Last day"
              min={schedule.start}
              onChange={(date) => set({ end: { kind: "on", date } })}
              value={end.date}
            />
          ) : null}
          {end.kind === "after" ? (
            <>
              <NumberField
                aria-label="How many times"
                className="repeat__count"
                maxValue={999}
                minValue={1}
                onChange={(count) => {
                  if (Number.isFinite(count)) set({ end: { kind: "after", count } });
                }}
                value={end.count}
              >
                <NumberField.Group>
                  <NumberField.DecrementButton />
                  <NumberField.Input />
                  <NumberField.IncrementButton />
                </NumberField.Group>
              </NumberField>
              <span className="repeat__unit">{end.count === 1 ? "time" : "times"}</span>
            </>
          ) : null}
        </div>
      </div>

      <p aria-live="polite" className="repeat__summary" data-invalid={endsBeforeStart || undefined}>
        <HugeiconsIcon aria-hidden="true" icon={RepeatIcon} size={16} strokeWidth={1.8} />
        <span>
          {endsBeforeStart ? "The last day is before the first." : describeSchedule(schedule)}
        </span>
      </p>
    </div>
  );
}

/** A first guess for "ends on": three months after the first day. */
function threeMonthsOn(start: string) {
  return parseDate(start).add({ months: 3 }).toString();
}

/** Whether the schedule can be saved as it stands. */
export function scheduleIsValid(schedule: Schedule) {
  return !(schedule.end.kind === "on" && schedule.end.date < schedule.start);
}
