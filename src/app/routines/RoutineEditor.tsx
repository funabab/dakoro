import { Button, Input, Label, Modal, TextArea, TextField } from "@heroui/react";
import { Delete02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState } from "react";
import { ChoiceRow, DurationPicker } from "../session-setup/SetupControls";
import { MODES, PLACES, useGoalExample } from "../session-setup/setup";
import { useKeyNames } from "../session-setup/useKeyNames";
import { WatchingLine } from "../session-setup/WatchingLine";
import { InfoTip } from "../shell/InfoTip";
import { TIPS } from "../shell/tips";
import { RepeatFields, scheduleIsValid } from "./RepeatFields";
import { nameFromGoal, type Routine, type RoutineDraft } from "./types";

/** Long enough for a name, short enough for "You missed …" in the activity log. */
const NAME_MAX = 40;

export interface RoutineEditorProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  /** The routine being edited; leave out to create one. */
  routine?: Routine;
  /** A new routine starts from this: the user's session defaults and a first schedule. */
  defaults: Omit<RoutineDraft, "name" | "goal">;
  /** The developers' maximum duration (PRD appendix A). */
  maxMinutes: number;
  /** Today in the user's recorded time zone. */
  today: string;
  /** Saving is under way. */
  busy?: boolean;
  /** Saving failed: said once, beside the button. */
  error?: string;
  /** Fix the goal placeholder (previews, tests). */
  example?: string;
  /** Open as if Save had been pressed, to show what's missing (previews). */
  showMissing?: boolean;
  onSave: (routine: Omit<Routine, "id">) => void;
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

function EditorForm({
  routine,
  defaults,
  maxMinutes,
  today,
  busy = false,
  error,
  example,
  showMissing = false,
  onSave,
  onDelete,
}: Omit<RoutineEditorProps, "isOpen" | "onOpenChange">) {
  const [draft, setDraft] = useState<RoutineDraft>(() =>
    routine
      ? { ...routine, mode: routine.mode ?? defaults.mode }
      : { name: "", goal: "", ...defaults },
  );
  const [tried, setTried] = useState(showMissing);
  const placeholder = useGoalExample(example);
  const keys = useKeyNames(draft.goal);
  const [savedNames, setSavedNames] = useState(routine?.keyNames);
  const set = (change: Partial<RoutineDraft>) => setDraft({ ...draft, ...change });
  const goal = draft.goal.trim();
  const onDevice = draft.where === "device";
  // A saved routine keeps its key names until its goal changes.
  const names = savedNames && goal === routine?.goal.trim() ? savedNames : keys.names;
  const missingGoal = tried && !goal;

  return (
    <form
      className="routine-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (!goal || !scheduleIsValid(draft.schedule) || busy) return;
        onSave({
          name: draft.name.trim() || nameFromGoal(goal, NAME_MAX),
          goal,
          where: draft.where,
          minutes: draft.minutes,
          mode: onDevice ? draft.mode : undefined,
          keyNames: onDevice ? names : [],
          schedule: draft.schedule,
        });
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
            <span className="routine-form__label" data-tip>
              <Label>Name</Label>
              <InfoTip about="Name">{TIPS.routineName}</InfoTip>
            </span>
            <Input
              maxLength={NAME_MAX}
              name="name"
              onChange={(event) => set({ name: event.target.value })}
              placeholder={nameFromGoal(goal, NAME_MAX) || nameFromGoal(placeholder)}
              value={draft.name}
            />
          </TextField>
          <div className="setup-tray">
            <div className="setup-row">
              <span className="setup-row__label">
                Where
                <InfoTip about="Where">{TIPS.where}</InfoTip>
              </span>
              <ChoiceRow
                label="Where"
                onChange={(where) => set({ where })}
                options={PLACES}
                value={draft.where}
              />
            </div>
            <div className="setup-row">
              <span className="setup-row__label">
                How long
                <InfoTip about="How long">{TIPS.howLong}</InfoTip>
              </span>
              <DurationPicker
                maxMinutes={maxMinutes}
                minutes={draft.minutes}
                onChange={(minutes) => set({ minutes })}
              />
            </div>
            <div className="setup-row" data-off={!onDevice || undefined}>
              <span className="setup-row__label">
                Mode
                <InfoTip about="Mode">{TIPS.mode}</InfoTip>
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
            onChange={(schedule) => set({ schedule })}
            schedule={draft.schedule}
            today={today}
          />
        </div>
      </div>
      <div className="routine-form__actions">
        {routine && onDelete ? (
          <Button
            aria-label={`Delete ${routine.name}`}
            className="routine-form__delete"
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
          {error ?? (routine ? "Changes apply from the next occurrence." : "")}
        </p>
        <Button isPending={busy} type="submit" variant="primary">
          {routine ? "Save" : "Create routine"}
        </Button>
      </div>
    </form>
  );
}
