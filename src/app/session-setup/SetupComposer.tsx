import { Button } from "@heroui/react";
import { ArrowRight02Icon, HourglassIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { type Ref, useEffect, useState } from "react";
import { Composer } from "../dashboard/Composer";
import type { SessionSetup } from "../dashboard/types";
import { ChoiceChip, ChoiceRow, DurationChip, DurationPicker } from "./SetupControls";
import { MODES, PLACES, prepareKeyNames, type SetupDraft } from "./setup";
import { WatchingLine } from "./WatchingLine";

/** How long after the last keystroke the key names are prepared. */
const PREPARE_MS = 600;

/**
 * Session setup inside the composer (PRD 9.4): the goal, where, how long
 * and, on this device, the mode and the "Watching for" line. It ends by
 * handing `SessionSetup` to the session view.
 *
 * Two variants for the owner to pick from (round 4):
 * - `chips`: the three choices are chips in the composer's bar, always
 *   there with the user's defaults; send starts the session.
 * - `tray`: send opens a tray under the goal with the same choices laid
 *   out in rows, and a Start session button.
 */
export function SetupComposer({
  variant,
  draft,
  onDraftChange,
  maxMinutes,
  voice = false,
  offline = false,
  busy = false,
  running,
  initialTrayOpen = false,
  inputRef,
  onStart,
}: {
  variant: "chips" | "tray";
  draft: SetupDraft;
  onDraftChange: (draft: SetupDraft) => void;
  /** The developers' maximum duration (PRD appendix A). */
  maxMinutes: number;
  voice?: boolean;
  offline?: boolean;
  /** Start was pressed and the models are still loading (PRD 9.10). */
  busy?: boolean;
  /** The goal of a session running in another tab or on another device. */
  running?: string;
  /** Show the tray from the start (previews). */
  initialTrayOpen?: boolean;
  inputRef?: Ref<HTMLTextAreaElement>;
  onStart: (setup: SessionSetup) => void;
}) {
  const [trayOpen, setTrayOpen] = useState(initialTrayOpen);
  const [prepared, setPrepared] = useState(draft.goal);
  const [edited, setEdited] = useState<string[] | null>(null);
  const goal = draft.goal.trim();
  const onDevice = draft.where === "device";

  useEffect(() => {
    if (prepared === draft.goal) return;
    const timer = setTimeout(() => setPrepared(draft.goal), PREPARE_MS);
    return () => clearTimeout(timer);
  }, [draft.goal, prepared]);

  const preparing = prepared !== draft.goal;
  // Clearing every name prepares them again from the goal.
  const names = edited && edited.length > 0 ? edited : prepareKeyNames(prepared);
  const set = (change: Partial<SetupDraft>) => onDraftChange({ ...draft, ...change });
  const locked = offline || Boolean(running);

  function start() {
    onStart({
      goal,
      where: draft.where,
      minutes: draft.minutes,
      mode: onDevice ? draft.mode : undefined,
      keyNames: onDevice ? names : [],
    });
  }

  const watching =
    onDevice && goal.length > 2 && !locked ? (
      <WatchingLine names={names} onChange={setEdited} preparing={preparing} />
    ) : null;

  if (running) {
    return (
      <Composer
        disabled
        label="What are you trying to get done?"
        onChange={() => {}}
        onSubmit={() => {}}
        placeholder="A session is in progress"
        tools={
          <p className="setup-running">
            <HugeiconsIcon aria-hidden="true" icon={HourglassIcon} size={16} strokeWidth={1.9} />
            <span>{running}</span>
          </p>
        }
        value=""
      />
    );
  }

  const tray = variant === "tray" && trayOpen && goal.length > 0;
  return (
    <Composer
      action={
        tray ? (
          <Button className="setup-start" isPending={busy} type="submit" variant="primary">
            Start session
            <HugeiconsIcon icon={ArrowRight02Icon} size={18} strokeWidth={2.2} />
          </Button>
        ) : undefined
      }
      busy={busy}
      disabled={locked}
      inputRef={inputRef}
      label="What are you trying to get done?"
      onChange={(value) => set({ goal: value })}
      onSubmit={variant === "tray" && !trayOpen ? () => setTrayOpen(true) : start}
      placeholder={
        offline ? "You're offline. Sessions wait for a connection." : "Describe your goal"
      }
      submitLabel={variant === "tray" ? "Next: where and how long" : "Start session"}
      tools={
        variant === "chips" ? (
          <>
            <ChoiceChip
              iconOnlyOnPhones
              label="Where"
              onChange={(where) => set({ where })}
              options={PLACES}
              value={draft.where}
            />
            <DurationChip
              maxMinutes={maxMinutes}
              minutes={draft.minutes}
              onChange={(minutes) => set({ minutes })}
            />
            {onDevice ? (
              <ChoiceChip
                label="Mode"
                onChange={(mode) => set({ mode })}
                options={MODES}
                value={draft.mode}
              />
            ) : null}
          </>
        ) : null
      }
      value={draft.goal}
      voice={voice}
    >
      {tray ? (
        <div className="setup-tray">
          <div className="setup-row">
            <span className="setup-row__label">Where</span>
            <ChoiceRow
              label="Where"
              onChange={(where) => set({ where })}
              options={PLACES}
              value={draft.where}
            />
          </div>
          <div className="setup-row">
            <span className="setup-row__label">How long</span>
            <DurationPicker
              maxMinutes={maxMinutes}
              minutes={draft.minutes}
              onChange={(minutes) => set({ minutes })}
            />
          </div>
          {onDevice ? (
            <div className="setup-row">
              <span className="setup-row__label">Mode</span>
              <ChoiceRow
                label="Mode"
                onChange={(mode) => set({ mode })}
                options={MODES}
                value={draft.mode}
              />
            </div>
          ) : null}
          {watching}
        </div>
      ) : (
        watching
      )}
    </Composer>
  );
}
