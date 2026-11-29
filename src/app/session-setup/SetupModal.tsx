import { Button, Label, Modal, TextArea, TextField } from "@heroui/react";
import { ArrowRight02Icon, HourglassIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState } from "react";
import type { SessionSetup } from "../dashboard/types";
import { InfoTip } from "../InfoTip";
import { OverlayTips } from "../OverlayTips";
import { ChoiceRow, DurationPicker } from "./SetupControls";
import {
  MODES,
  PLACES,
  SETUP_TIPS,
  type SetupDraft,
  toSessionSetup,
  useGoalExample,
} from "./setup";
import { useKeyNames } from "./useKeyNames";
import { WatchingLine } from "./WatchingLine";

export interface SetupModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  /** The user's settings for a new session (PRD 9.15). */
  defaults: Omit<SetupDraft, "goal">;
  /** The developers' maximum duration (PRD appendix A). */
  maxMinutes: number;
  /** Start was pressed and the models are still loading (PRD 9.10). */
  busy?: boolean;
  /** The goal of a session already running elsewhere (PRD 9.4). */
  running?: string;
  /** Open with this draft (previews, and "do again" from other pages). */
  initial?: Partial<SetupDraft>;
  /** Fix the placeholder's goal example (previews, tests). */
  example?: string;
  onStart: (setup: SessionSetup) => void;
}

/**
 * Session setup as a form in a modal (PRD 9.4), opened by Start session
 * in the sidebar and the phone drawer: the goal, then where, how long,
 * the mode and the "Watching for" line laid out in rows, then Start
 * session. For people who'd rather fill a form than a chat box; the
 * dashboard's composer does the same in one line (owner, round 4).
 * It hands over the same `SessionSetup`.
 */
export function SetupModal({ isOpen, onOpenChange, ...form }: SetupModalProps) {
  return (
    <Modal isOpen={isOpen} onOpenChange={onOpenChange}>
      <Modal.Backdrop>
        <Modal.Container placement="center" size="lg">
          <Modal.Dialog aria-label="Start a session" className="setup-modal">
            <Modal.CloseTrigger />
            {/* Mounted with the dialog, so every opening starts from the defaults. */}
            <OverlayTips>
              <SetupForm {...form} />
            </OverlayTips>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}

function SetupForm({
  defaults,
  maxMinutes,
  busy = false,
  running,
  initial,
  example,
  onStart,
}: Omit<SetupModalProps, "isOpen" | "onOpenChange">) {
  const [draft, setDraft] = useState<SetupDraft>({ goal: "", ...defaults, ...initial });
  const placeholder = useGoalExample(example);
  const { names, preparing, setNames } = useKeyNames(draft.goal);
  const set = (change: Partial<SetupDraft>) => setDraft({ ...draft, ...change });
  const onDevice = draft.where === "device";
  const goal = draft.goal.trim();

  if (running) {
    return (
      <div className="setup-modal__running">
        <Modal.Heading className="setup-modal__title">A session is in progress</Modal.Heading>
        <p className="setup-running">
          <HugeiconsIcon aria-hidden="true" icon={HourglassIcon} size={16} strokeWidth={1.9} />
          <span>{running}</span>
        </p>
      </div>
    );
  }

  return (
    <form
      className="setup-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (goal && !busy) onStart(toSessionSetup(draft, names));
      }}
    >
      <TextField className="setup-form__goal" fullWidth>
        <Label>
          <Modal.Heading className="setup-modal__title">What are we getting done?</Modal.Heading>
        </Label>
        <TextArea
          autoFocus
          name="goal"
          onChange={(event) => set({ goal: event.target.value })}
          placeholder={placeholder}
          rows={3}
          value={draft.goal}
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
        {onDevice ? (
          <div className="setup-row">
            <span className="setup-row__label info-line">
              <span>Mode</span>
              <InfoTip content={SETUP_TIPS.mode} label="Mode" />
            </span>
            <ChoiceRow
              label="Mode"
              onChange={(mode) => set({ mode })}
              options={MODES}
              value={draft.mode}
            />
          </div>
        ) : null}
        {onDevice ? (
          <div className="setup-row" data-watching>
            {goal.length > 2 ? (
              <WatchingLine names={names} onChange={setNames} preparing={preparing} />
            ) : null}
          </div>
        ) : null}
      </div>
      <div className="setup-form__actions">
        <Button isDisabled={!goal && !busy} isPending={busy} type="submit" variant="primary">
          Start session
          <HugeiconsIcon icon={ArrowRight02Icon} size={18} strokeWidth={2.2} />
        </Button>
      </div>
    </form>
  );
}
