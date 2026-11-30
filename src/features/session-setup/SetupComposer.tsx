import { HourglassIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { Ref } from "react";
import { InfoTip } from "../../shared/InfoTip";
import { Composer } from "../dashboard/Composer";
import type { SessionSetup } from "../dashboard/types";
import { ChoiceChip, DurationChip } from "./SetupControls";
import {
  COMPOSER_TIP,
  MODES,
  PLACES,
  type SetupDraft,
  toSessionSetup,
  useGoalExample,
} from "./setup";
import { useKeyNames } from "./useKeyNames";
import { WatchingLine } from "./WatchingLine";

/**
 * Session setup inside the dashboard's composer (PRD 9.4): the goal, and
 * where, how long and the mode as chips in the composer's bar, holding the
 * user's defaults. Send starts the session in one step. The same setup as
 * a form lives in `SetupModal` (owner, round 4: keep both). Typed only:
 * voice input belongs to the chat with Buddy (PRD 9.8).
 */
export function SetupComposer({
  draft,
  onDraftChange,
  maxMinutes,
  offline = false,
  busy = false,
  running,
  example,
  inputRef,
  onStart,
}: {
  draft: SetupDraft;
  onDraftChange: (draft: SetupDraft) => void;
  /** The developers' maximum duration (PRD appendix A). */
  maxMinutes: number;
  offline?: boolean;
  /** Start was pressed and the models are still loading (PRD 9.10). */
  busy?: boolean;
  /** The goal of a session running in another tab or on another device. */
  running?: string;
  /** Fix the placeholder's goal example (previews, tests); random otherwise. */
  example?: string;
  inputRef?: Ref<HTMLTextAreaElement>;
  onStart: (setup: SessionSetup) => void;
}) {
  const placeholder = useGoalExample(example);
  const { names, preparing, limited, setNames } = useKeyNames(draft.goal);
  const onDevice = draft.where === "device";
  const set = (change: Partial<SetupDraft>) => onDraftChange({ ...draft, ...change });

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

  const duration = (
    <DurationChip
      maxMinutes={maxMinutes}
      minutes={draft.minutes}
      onChange={(minutes) => set({ minutes })}
    />
  );
  const tip = <InfoTip content={COMPOSER_TIP} label="Session settings" />;

  return (
    <Composer
      busy={busy}
      disabled={offline}
      inputRef={inputRef}
      label="What are you trying to get done?"
      onChange={(goal) => set({ goal })}
      onSubmit={() => onStart(toSessionSetup(draft, names))}
      placeholder={offline ? "You're offline. Sessions wait for a connection." : placeholder}
      tools={
        <>
          <ChoiceChip
            label="Where"
            onChange={(where) => set({ where })}
            options={PLACES}
            value={draft.where}
          />
          {/* One tip after the chips, as the approved preview shows: the three
              settings shape the session together (owner, 2026-11-29). It is
              paired with the last chip, so on a narrow screen the two wrap
              together and the (i) never sits alone on a line. */}
          {onDevice ? (
            <>
              {duration}
              <span className="composer__pair">
                <ChoiceChip
                  label="Mode"
                  onChange={(mode) => set({ mode })}
                  options={MODES}
                  value={draft.mode}
                />
                {tip}
              </span>
            </>
          ) : (
            <span className="composer__pair">
              {duration}
              {tip}
            </span>
          )}
        </>
      }
      value={draft.goal}
    >
      {onDevice && draft.goal.trim().length > 2 && !offline ? (
        <WatchingLine limited={limited} names={names} onChange={setNames} preparing={preparing} />
      ) : null}
    </Composer>
  );
}
