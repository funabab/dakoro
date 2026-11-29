import { Button, Chip, Dropdown, Label } from "@heroui/react";
import {
  Delete02Icon,
  Download04Icon,
  Forward01Icon,
  LinkSquare02Icon,
  MoreHorizontalIcon,
  PencilEdit02Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { MODES, PLACES } from "../session-setup/setup";
import { describeRepeat, googleCalendarUrl, runsOn } from "./schedule";
import type { RoutineListing } from "./types";

export interface RoutineActions {
  /** Joining and skipping need trusted time, so they pause offline (PRD 9.18). */
  offline?: boolean;
  /** A session is in progress: nothing can be joined. */
  locked?: boolean;
  onJoin?: (routine: RoutineListing) => void;
  onSkip?: (routine: RoutineListing) => void;
  onEdit?: (routine: RoutineListing) => void;
  onDelete?: (routine: RoutineListing) => void;
  onDownload?: (routine: RoutineListing) => void;
}

/** The setup in a few words: "25 min · Focused · This device". */
function setupLine(routine: RoutineListing) {
  return [
    `${routine.minutes} min`,
    routine.mode ? MODES[routine.mode].label : undefined,
    PLACES[routine.where].label,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** What happened to the occurrence before the next one, when it wasn't joined. */
function LastChip({ routine }: { routine: RoutineListing }) {
  if (!routine.last) return null;
  return (
    <Chip
      className="rt-last"
      color={routine.last.kind === "missed" ? "danger" : "default"}
      size="sm"
      variant="soft"
    >
      {routine.last.label}
    </Chip>
  );
}

/** Join shows only while the routine is due, as on the dashboard. */
function JoinButton({ routine, actions }: { routine: RoutineListing; actions: RoutineActions }) {
  if (!routine.due) return null;
  return (
    <Button
      aria-label={`Join ${routine.name}`}
      isDisabled={actions.offline || actions.locked}
      onPress={() => actions.onJoin?.(routine)}
      variant="primary"
    >
      Join
    </Button>
  );
}

/**
 * Everything else, behind one button in the routine itself: skipping the
 * next occurrence (only before it starts, PRD 9.11), Edit, the two
 * calendar actions and Delete.
 */
function RoutineMenu({ routine, actions }: { routine: RoutineListing; actions: RoutineActions }) {
  return (
    <Dropdown>
      <Button aria-label={`More for ${routine.name}`} isIconOnly variant="ghost">
        <HugeiconsIcon icon={MoreHorizontalIcon} size={20} strokeWidth={2} />
      </Button>
      <Dropdown.Popover placement="bottom end">
        <Dropdown.Menu
          aria-label={routine.name}
          disabledKeys={actions.offline ? ["skip"] : []}
          onAction={(key) => {
            if (key === "skip") actions.onSkip?.(routine);
            if (key === "edit") actions.onEdit?.(routine);
            if (key === "ics") actions.onDownload?.(routine);
            if (key === "delete") actions.onDelete?.(routine);
          }}
        >
          {routine.due ? null : (
            <Dropdown.Item id="skip" textValue={`Skip ${routine.next}`}>
              <HugeiconsIcon icon={Forward01Icon} size={18} strokeWidth={1.8} />
              <Label>Skip {routine.next}</Label>
            </Dropdown.Item>
          )}
          <Dropdown.Item id="edit" textValue="Edit">
            <HugeiconsIcon icon={PencilEdit02Icon} size={18} strokeWidth={1.8} />
            <Label>Edit</Label>
          </Dropdown.Item>
          <Dropdown.Item id="ics" textValue="Calendar file">
            <HugeiconsIcon icon={Download04Icon} size={18} strokeWidth={1.8} />
            <Label>Calendar file</Label>
          </Dropdown.Item>
          <Dropdown.Item
            href={googleCalendarUrl(routine.name, routine.schedule, routine.minutes)}
            id="google"
            rel="noreferrer"
            target="_blank"
            textValue="Google Calendar"
          >
            <HugeiconsIcon icon={LinkSquare02Icon} size={18} strokeWidth={1.8} />
            <Label>Google Calendar</Label>
          </Dropdown.Item>
          <Dropdown.Item id="delete" textValue="Delete" variant="danger">
            <HugeiconsIcon icon={Delete02Icon} size={18} strokeWidth={1.8} />
            <Label>Delete</Label>
          </Dropdown.Item>
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}

/**
 * Layout A: one full-width row per routine, the dashboard's Upcoming row
 * with the repeat and setup added to its quiet line, and a chip when the
 * occurrence before was skipped or missed. The row that is due is the
 * only one with an ink line and a button.
 */
export function RoutineList({
  routines,
  ...actions
}: { routines: readonly RoutineListing[] } & RoutineActions) {
  return (
    <ul className="up__rows">
      {routines.map((routine) => (
        <li className="up-row rt-row" data-due={routine.due || undefined} key={routine.id}>
          <p className="up-row__main">
            <span>
              <b>{routine.due ? `Now · ${routine.closesIn} min left` : routine.next}</b>
              <i aria-hidden="true"> · </i>
              {describeRepeat(routine.schedule)}
              <i aria-hidden="true"> · </i>
              {setupLine(routine)}
              <LastChip routine={routine} />
            </span>
            <strong>{routine.name}</strong>
          </p>
          <JoinButton actions={actions} routine={routine} />
          <RoutineMenu actions={actions} routine={routine} />
        </li>
      ))}
    </ul>
  );
}

const STRIP = new Intl.DateTimeFormat("en", { weekday: "narrow", timeZone: "UTC" });

/**
 * Layout B: a card per routine, with a strip of the next seven days
 * showing which ones it runs on.
 */
export function RoutineCards({
  routines,
  today,
  ...actions
}: { routines: readonly RoutineListing[]; today: string } & RoutineActions) {
  const first = new Date(`${today}T00:00:00Z`).getTime();
  return (
    <ul className="rt-cards">
      {routines.map((routine) => (
        <li className="rt-card" data-due={routine.due || undefined} key={routine.id}>
          <div className="rt-card__head">
            <strong>{routine.name}</strong>
            <RoutineMenu actions={actions} routine={routine} />
          </div>
          <p className="rt-card__next">
            <b>{routine.due ? `Now · ${routine.closesIn} min left` : routine.next}</b>
            <LastChip routine={routine} />
          </p>
          <ol aria-hidden="true" className="rt-card__week">
            {runsOn(routine.schedule, today).map((runs, index) => {
              const day = new Date(first + index * 86_400_000);
              return (
                <li data-on={runs || undefined} key={day.toISOString()}>
                  {STRIP.format(day)}
                </li>
              );
            })}
          </ol>
          <p className="rt-card__meta">
            {describeRepeat(routine.schedule)}
            <br />
            {setupLine(routine)}
          </p>
          <JoinButton actions={actions} routine={routine} />
        </li>
      ))}
    </ul>
  );
}
