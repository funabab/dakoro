import {
  Alert02Icon,
  Calendar03Icon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Forward01Icon,
  HourglassIcon,
  PauseCircleIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { AwardIcon } from "../achievements/Badge";
import type { ActivityRow } from "./log";

/**
 * The icon a log row shows, by the kind of entry. Award rows use the badge's
 * own centre icon instead (PRD B.10).
 */
const ROW_ICON = {
  "session-completed": CheckmarkCircle02Icon,
  "session-not-completed": CancelCircleIcon,
  "session-interrupted": PauseCircleIcon,
  "session-technical-issue": Alert02Icon,
  "session-extended": HourglassIcon,
  "routine-missed": Clock01Icon,
  "routine-skipped": Forward01Icon,
  "routine-created": Calendar03Icon,
  "routine-changed": Calendar03Icon,
  "routine-deleted": Calendar03Icon,
} as const;

/** One row's icon, shared by the Activity page and the dashboard's card. */
export function RowIcon({ row }: { row: Pick<ActivityRow, "kind" | "tone" | "awardId"> }) {
  const icon = ROW_ICON[row.kind as keyof typeof ROW_ICON];
  return (
    <span aria-hidden="true" className="rows__icon" data-tone={row.tone}>
      {row.kind === "award" && row.awardId ? (
        <AwardIcon id={row.awardId} size={28} />
      ) : icon ? (
        <HugeiconsIcon icon={icon} size={18} strokeWidth={1.9} />
      ) : null}
    </span>
  );
}
