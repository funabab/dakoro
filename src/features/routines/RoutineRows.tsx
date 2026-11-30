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
import type { RoutineRow } from "./rows";

export interface RoutineActions {
  /** Joining and skipping need trusted time, so they pause offline (PRD 9.18). */
  offline?: boolean;
  /** An action is already running. */
  busy?: boolean;
  onJoin?: (row: RoutineRow) => void;
  onSkip?: (row: RoutineRow) => void;
  onEdit?: (row: RoutineRow) => void;
  onDelete?: (row: RoutineRow) => void;
  onCalendarFile?: (row: RoutineRow) => void;
  onGoogleCalendar?: (row: RoutineRow) => void;
  /** Loads the calendar module on menu open, so Google Calendar opens at once. */
  onPrepareCalendar?: () => void;
}

/** What happened to the occurrence before the next one, when it wasn't joined. */
function LastChip({ row }: { row: RoutineRow }) {
  if (!row.lastText) return null;
  return (
    <Chip
      className="rt-last"
      color={row.listing.last?.kind === "routine-missed" ? "danger" : "default"}
      size="sm"
      variant="soft"
    >
      {row.lastText}
    </Chip>
  );
}

/** Join shows only while the routine is due, as on the dashboard. */
function JoinButton({ row, actions }: { row: RoutineRow; actions: RoutineActions }) {
  if (!row.due) return null;
  return (
    <Button
      aria-label={`Join ${row.routine.name}`}
      isDisabled={actions.offline || actions.busy}
      onPress={() => actions.onJoin?.(row)}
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
function RoutineMenu({ row, actions }: { row: RoutineRow; actions: RoutineActions }) {
  const skipped = actions.offline ? ["skip", "edit", "delete"] : [];
  return (
    <Dropdown onOpenChange={(open) => open && actions.onPrepareCalendar?.()}>
      <Button
        aria-label={`More for ${row.routine.name}`}
        isDisabled={actions.busy}
        isIconOnly
        variant="ghost"
      >
        <HugeiconsIcon icon={MoreHorizontalIcon} size={20} strokeWidth={2} />
      </Button>
      <Dropdown.Popover placement="bottom end">
        <Dropdown.Menu
          aria-label={row.routine.name}
          disabledKeys={skipped}
          onAction={(key) => {
            if (key === "skip") actions.onSkip?.(row);
            if (key === "edit") actions.onEdit?.(row);
            if (key === "ics") actions.onCalendarFile?.(row);
            if (key === "google") actions.onGoogleCalendar?.(row);
            if (key === "delete") actions.onDelete?.(row);
          }}
        >
          {row.due || row.listing.next === null ? null : (
            <Dropdown.Item id="skip" textValue={`Skip ${row.nextText}`}>
              <HugeiconsIcon icon={Forward01Icon} size={18} strokeWidth={1.8} />
              <Label>Skip {row.nextText}</Label>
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
          <Dropdown.Item id="google" textValue="Google Calendar">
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
 * One full-width row per routine, the dashboard's Upcoming row with the
 * repeat and the setup added to its quiet line, and a chip when the
 * occurrence before was skipped or missed. The row that is due is the only
 * one with an ink line and a button.
 */
export function RoutineList({
  rows,
  ...actions
}: { rows: readonly RoutineRow[] } & RoutineActions) {
  return (
    <ul className="up__rows">
      {rows.map((row) => (
        <li className="up-row rt-row" data-due={row.due || undefined} key={row.routine.id}>
          <p className="up-row__main">
            <span>
              <b>{row.due ? `Now · ${row.closesIn} min left` : row.nextText}</b>
              <i aria-hidden="true">{"\u00A0· "}</i>
              {row.repeatText}
              <i aria-hidden="true">{"\u00A0· "}</i>
              {row.setupText}
              <LastChip row={row} />
            </span>
            <strong>{row.routine.name}</strong>
          </p>
          <JoinButton actions={actions} row={row} />
          <RoutineMenu actions={actions} row={row} />
        </li>
      ))}
    </ul>
  );
}
