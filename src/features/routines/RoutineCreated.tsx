import { Button, Modal } from "@heroui/react";
import { Calendar03Icon, Download04Icon, LinkSquare02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { nextStart } from "~/lib/routines/occurrences";
import type { Routine } from "~/lib/routines/routine";
import { formatStart } from "~/lib/routines/schedule";
import { Eri } from "../../shared/Eri";
import { InfoTip } from "../../shared/InfoTip";
import { ROUTINE_TIPS } from "./tips";

/**
 * Right after a routine is created (PRD 9.11): when its first session is,
 * and the two ways to put it in a calendar. A small dialog of its own, so
 * the editor never has to change shape. The same two actions stay in each
 * routine's menu for later.
 */
export function RoutineCreated({
  routine,
  now,
  joinWindowMinutes,
  onOpenChange,
  onCalendarFile,
  onGoogleCalendar,
}: {
  /** The routine just created; leave out to keep the dialog closed. */
  routine?: Routine;
  /** The trusted clock's now, in milliseconds. */
  now: number;
  joinWindowMinutes: number;
  onOpenChange: (open: boolean) => void;
  /** Download the ICS file, with a reminder at the start time. */
  onCalendarFile?: (routine: Routine) => void;
  onGoogleCalendar?: (routine: Routine) => void;
}) {
  const first = routine ? nextStart(routine, now, joinWindowMinutes) : null;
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
                  {first === null
                    ? "No sessions left"
                    : formatStart(first, routine.schedule.timeZone)}
                </p>
                <p className="routine-created__add">
                  <span className="info-line">
                    <span>Add to calendar</span>
                    <InfoTip content={ROUTINE_TIPS.calendarFile} label="Calendar file" />
                  </span>
                </p>
                <div className="routine-created__calendar">
                  <Button onPress={() => onCalendarFile?.(routine)} variant="secondary">
                    <HugeiconsIcon icon={Download04Icon} size={18} strokeWidth={1.9} />
                    Calendar file
                  </Button>
                  <Button onPress={() => onGoogleCalendar?.(routine)} variant="secondary">
                    <HugeiconsIcon icon={LinkSquare02Icon} size={18} strokeWidth={1.9} />
                    Google Calendar
                  </Button>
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
