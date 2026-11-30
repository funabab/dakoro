import { Button, Input, Label, Modal, TextArea, TextField } from "@heroui/react";
import { Delete02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState } from "react";
import type { DesignRoutineDraft, Routine, RoutineSaveInput } from "~/lib/routines/routine";
import {
  fromDesignDraft,
  nameFromGoal,
  ROUTINE_NAME_MAX,
  toDesignDraft,
} from "~/lib/routines/routine";
import type { Schedule } from "~/lib/routines/schedule";
import { InfoTip } from "../../shared/InfoTip";
import { ChoiceRow, DurationPicker } from "../session-setup/SetupControls";
import { MODES, PLACES, SETUP_TIPS, useGoalExample } from "../session-setup/setup";
import { useKeyNames } from "../session-setup/useKeyNames";
import { WatchingLine } from "../session-setup/WatchingLine";
import { RepeatFields, scheduleIsValid } from "./RepeatFields";
import { ROUTINE_TIPS } from "./tips";

export interface RoutineEditorProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  /** The routine being edited; leave out to create one. */
  routine?: Routine;
  /** A new routine starts from this: the user's session defaults and a first schedule. */
  defaults: Omit<DesignRoutineDraft, "name" | "goal">;
  /** The developers' maximum duration (PRD appendix A). */
  maxMinutes: number;
  /** Today in the user's recorded time zone. */
  today: string;
  /** Saving is under way. */
  busy?: boolean;
  /** Saving failed: said once, beside the button. */
  error?: string;
  /** Nothing that records a time can be saved offline (PRD 9.18). */
  offline?: boolean;
  /** Fix the goal placeholder (previews, tests). */
  example?: string;
  /** Open as if Save had been pressed, to show what's missing (previews). */
  showMissing?: boolean;
  onSave: (input: RoutineSaveInput) => void;
  onDelete?: () => void;
}

/**
 * Creating and editing a routine (PRD 9.11): the session setup on the
 * left, exactly as Start session asks it, and when it repeats on the
 * right. One dialog, two columns, no steps. Every row keeps its height
 * whatever is chosen (an offline routine dims Mode instead of removing
 * it), so nothing in the form moves while it is filled in.
 */
export function RoutineEditor({ isOpen, onOpenChange, ...form }: RoutineEditorProps) {
  return (
    <Modal isOpen={isOpen} onOpenChange={onOpenChange}>
      <Modal.Backdrop>
        <Modal.Container placement="center" scroll="inside" size="lg">
          <Modal.Dialog
            aria-label={form.routine ? "Edit routine" : "New routine"}
            className="routine-editor"
          >
            <Modal.CloseTrigger />
            <EditorForm {...form} />
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}

/**
 * The Starts picker's floor: today for a new routine, but an edited routine
 * whose first day has passed keeps that day selectable (the stored start is
 * what the engine keeps anyway).
 */
export function earliestStart(routine: Routine | undefined, today: string): string {
  return routine && routine.schedule.start < today ? routine.schedule.start : today;
}

function EditorForm({
  routine,
  defaults,
  maxMinutes,
  today,
  busy = false,
  error,
  offline = false,
  example,
  showMissing = false,
  onSave,
  onDelete,
}: Omit<RoutineEditorProps, "isOpen" | "onOpenChange">) {
  const [draft, setDraft] = useState<DesignRoutineDraft>(() =>
    routine
      ? toDesignDraft(routine)
      : { name: "", goal: "", ...defaults, schedule: { ...defaults.schedule } },
  );
  const [tried, setTried] = useState(showMissing);
  const placeholder = useGoalExample(example);
  const keys = useKeyNames(draft.goal);
  const [savedNames, setSavedNames] = useState(routine ? [...routine.keyNames] : undefined);
  const set = (change: Partial<DesignRoutineDraft>) => setDraft({ ...draft, ...change });
  const goal = draft.goal.trim();
  const onDevice = draft.where === "device";
  // A saved routine keeps its key names until its goal changes.
  const names = savedNames && goal === routine?.goal.trim() ? savedNames : keys.names;
  const missingGoal = tried && !goal;
  const blocked = busy || offline;

  function submit() {
    setTried(true);
    if (!goal || !scheduleIsValid(draft.schedule) || blocked) return;
    onSave({
      ...fromDesignDraft(draft),
      keyNames: onDevice ? [...names] : [],
    });
  }

  return (
    <form
      className="routine-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <Modal.Heading className="setup-modal__title">
        {routine ? "Edit routine" : "New routine"}
      </Modal.Heading>
      <div className="routine-form__cols">
        <div className="routine-form__col">
          <TextField className="routine-form__field" fullWidth isInvalid={missingGoal}>
            <span className="routine-form__label">
              <Label>Goal</Label>
              {/* Kept in the label's line, so saying it's missing moves nothing. */}
              <span aria-live="polite" className="routine-form__missing">
                {missingGoal ? "Say what the session is for" : ""}
              </span>
            </span>
            <TextArea
              autoFocus={!routine}
              name="goal"
              onChange={(event) => set({ goal: event.target.value })}
              placeholder={placeholder}
              rows={3}
              value={draft.goal}
            />
          </TextField>
          <TextField className="routine-form__field" fullWidth>
            <span className="routine-form__label info-line">
              <Label>Name</Label>
              <InfoTip content={ROUTINE_TIPS.name} label="Name" />
            </span>
            <Input
              maxLength={ROUTINE_NAME_MAX}
              name="name"
              onChange={(event) => set({ name: event.target.value })}
              placeholder={nameFromGoal(goal, ROUTINE_NAME_MAX) || nameFromGoal(placeholder)}
              value={draft.name}
            />
          </TextField>
          <div className="setup-tray">
            <div className="setup-row">
              <span className="setup-row__label info-line">
                <span>Where</span>
                <InfoTip content={SETUP_TIPS.where} label="Where" />
              </span>
              <ChoiceRow
                label="Where"
                onChange={(where) => set({ where })}
                options={PLACES}
                value={draft.where}
              />
            </div>
            <div className="setup-row">
              <span className="setup-row__label info-line">
                <span>How long</span>
                <InfoTip content={SETUP_TIPS.minutes} label="How long" />
              </span>
              <DurationPicker
                maxMinutes={maxMinutes}
                minutes={draft.minutes}
                onChange={(minutes) => set({ minutes })}
              />
            </div>
            <div className="setup-row" data-off={!onDevice || undefined}>
              <span className="setup-row__label info-line">
                <span>Mode</span>
                <InfoTip content={SETUP_TIPS.mode} label="Mode" />
              </span>
              <ChoiceRow
                isDisabled={!onDevice}
                label="Mode"
                onChange={(mode) => set({ mode })}
                options={MODES}
                value={draft.mode}
              />
            </div>
            <div className="setup-row" data-watching>
              {onDevice && goal.length > 2 ? (
                <WatchingLine
                  names={names}
                  onChange={(next) => {
                    setSavedNames(undefined);
                    keys.setNames(next);
                  }}
                  preparing={keys.preparing && names === keys.names}
                />
              ) : null}
            </div>
          </div>
        </div>
        <div className="routine-form__col">
          <RepeatFields
            earliest={earliestStart(routine, today)}
            onChange={(schedule: Schedule) => set({ schedule })}
            schedule={draft.schedule}
          />
        </div>
      </div>
      <div className="routine-form__actions">
        {routine && onDelete ? (
          <Button
            aria-label={`Delete ${routine.name}`}
            className="routine-form__delete"
            isDisabled={offline}
            onPress={onDelete}
            variant="ghost"
          >
            <HugeiconsIcon icon={Delete02Icon} size={18} strokeWidth={1.9} />
            Delete
          </Button>
        ) : null}
        <p
          aria-live="polite"
          className="routine-form__note"
          data-error={Boolean(error) || undefined}
        >
          {error ??
            (offline
              ? "You're offline. Changes wait until you're back online."
              : routine
                ? "Changes apply from the next occurrence."
                : "")}
        </p>
        <Button isPending={busy} isDisabled={offline} type="submit" variant="primary">
          {routine ? "Save" : "Create routine"}
        </Button>
      </div>
    </form>
  );
}
