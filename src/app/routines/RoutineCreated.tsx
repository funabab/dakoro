import { Button, Modal } from "@heroui/react";
import { Calendar03Icon, Download04Icon, LinkSquare02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Eri } from "../Eri";
import { InfoTip } from "../shell/InfoTip";
import { TIPS } from "../shell/tips";
import { formatStart, googleCalendarUrl, nextStart } from "./schedule";
import type { Routine } from "./types";

/**
 * Right after a routine is created (PRD 9.11): when its first session is,
 * and the two ways to put it in a calendar. A small dialog of its own, so
 * the editor never has to change shape. The same two actions stay in each
 * routine's menu for later.
 */
export function RoutineCreated({
  routine,
  now,
  onOpenChange,
  onDownload,
}: {
  /** The routine just created; `undefined` keeps the dialog closed. */
  routine?: Routine;
  /** Now, as the user's wall clock: "YYYY-MM-DDTHH:MM". */
  now: string;
  onOpenChange: (open: boolean) => void;
  /** Download the ICS file, with a reminder at the start time. */
  onDownload?: (routine: Routine) => void;
}) {
  const first = routine ? nextStart(routine.schedule, now) : undefined;
  return (
    <Modal isOpen={Boolean(routine)} onOpenChange={onOpenChange}>
      <Modal.Backdrop>
        <Modal.Container placement="center" size="sm">
          <Modal.Dialog aria-labelledby="created-title" className="routine-created">
            {routine ? (
              <>
                <Eri pose="cheer" size={96} />
                <Modal.Heading className="setup-modal__title" id="created-title">
                  {routine.name}
                </Modal.Heading>
                <p className="routine-created__when">
                  <HugeiconsIcon
                    aria-hidden="true"
                    icon={Calendar03Icon}
                    size={18}
                    strokeWidth={1.9}
                  />
                  <span className="sr-only">First session: </span>
                  {first ? formatStart(first) : "No sessions left"}
                </p>
                <p className="routine-created__add">
                  Add to calendar
                  <InfoTip about="Calendar file">{TIPS.calendarFile}</InfoTip>
                </p>
                <div className="routine-created__calendar">
                  <Button onPress={() => onDownload?.(routine)} variant="secondary">
                    <HugeiconsIcon icon={Download04Icon} size={18} strokeWidth={1.9} />
                    Calendar file
                  </Button>
                  <a
                    className="button button--secondary button--md"
                    href={googleCalendarUrl(routine.name, routine.schedule, routine.minutes)}
                    rel="noreferrer"
                    target="_blank"
                  >
                    <HugeiconsIcon icon={LinkSquare02Icon} size={18} strokeWidth={1.9} />
                    Google Calendar
                  </a>
                </div>
                <Button className="routine-created__done" fullWidth slot="close" variant="primary">
                  Done
                </Button>
              </>
            ) : null}
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}
