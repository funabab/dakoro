import { Button, Label, TextArea, TextField } from "@heroui/react";
import { ArrowUp02Icon, Mic01Icon, StopIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { type CSSProperties, useEffect, useState } from "react";
import { InfoTip, type InfoTipContent } from "../../../shared/InfoTip";
import { SESSION_TIPS } from "../tips";

/** Resting heights of the level bars, so they read as a voice when still. */
const BARS = [0.35, 0.6, 0.9, 0.5, 0.75, 1, 0.55, 0.8, 0.4, 0.65, 0.3] as const;

/** Below this many seconds the listening state shows the time left (PRD 9.8). */
const WARN_SECONDS = 10;

/**
 * The one place the user answers Buddy: the plan in the intro and "What got
 * in the way?" at the end (PRD 9.4, 9.7, 9.8). A message box with its own
 * buttons inside it. The mic only exists when on-device recognition does.
 *
 * While listening the box keeps its size and shows that Buddy is
 * listening: calm level bars and "Listening". The words heard are never
 * shown (owner, round 5): on-device recognition makes mistakes that
 * Gemini Nano reads past, and seeing them would only worry the user.
 * Stop sends what was said; Cancel, or Escape, throws it away and returns
 * to the empty box (owner, round 5). Typed text shows as usual while
 * typing.
 */
export function Composer({
  label,
  placeholder,
  voice,
  listening = false,
  secondsLeft,
  initialValue = "",
  isDisabled = false,
  skipLabel,
  about,
  tip,
  onSend,
  onMic,
  onStop,
  onCancel,
  onSkip,
  onEnd,
}: {
  /** Accessible name; Buddy's words above are the visible question. */
  label: string;
  /** A way out while the answer is still being written. */
  onEnd?: () => void;
  placeholder: string;
  /** On-device speech recognition is available. */
  voice: boolean;
  listening?: boolean;
  /** Time left to speak; shown only when it is about to run out. */
  secondsLeft?: number;
  initialValue?: string;
  isDisabled?: boolean;
  /** Shows a quiet way past the question, such as Skip. */
  skipLabel?: string;
  /** What the question is about, for the info tip: "your plan". */
  about?: string;
  /** Why Buddy asks and what happens to the answer. */
  tip?: InfoTipContent;
  onSend?: (text: string) => void;
  onMic?: () => void;
  /** Stops listening and sends what was heard. */
  onStop?: () => void;
  /** Stops listening and throws away what was heard; nothing is sent. */
  onCancel?: () => void;
  onSkip?: () => void;
}) {
  const [typed, setTyped] = useState(initialValue);
  const canSend = typed.trim().length > 0 && !isDisabled;
  // Escape cancels from anywhere: the mic button that had focus is gone.
  useEffect(() => {
    if (!listening) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel?.();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [listening, onCancel]);
  const ending = secondsLeft !== undefined && secondsLeft <= WARN_SECONDS;
  return (
    <div className="ses-composer" data-listening={listening || undefined}>
      <div className="ses-composer__body">
        <TextField
          className="ses-composer__field"
          isDisabled={isDisabled || listening}
          onChange={setTyped}
          value={typed}
        >
          <Label className="sr-only">{label}</Label>
          <TextArea
            className="ses-composer__input"
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && canSend) {
                event.preventDefault();
                onSend?.(typed.trim());
              }
            }}
            placeholder={placeholder}
            rows={2}
          />
        </TextField>
        {listening ? (
          <div className="ses-composer__listening">
            <p role="status">
              <span aria-hidden="true" className="ses-composer__level">
                {BARS.map((height, index) => (
                  <i
                    // biome-ignore lint/suspicious/noArrayIndexKey: a fixed row of bars
                    key={index}
                    style={{ "--bar": height, "--i": index } as CSSProperties}
                  />
                ))}
              </span>
              <span>Listening</span>
              {ending ? <span className="ses-composer__left">{secondsLeft} s left</span> : null}
            </p>
            <InfoTip content={SESSION_TIPS.listening} label="Listening" />
          </div>
        ) : null}
      </div>
      <div className="ses-composer__row">
        <span className="ses-composer__lead">
          {skipLabel ? (
            <Button isDisabled={isDisabled} onPress={onSkip} size="sm" variant="ghost">
              {skipLabel}
            </Button>
          ) : null}
          {onEnd ? (
            // Outlined, so the way out reads as a button and not as part of
            // the question's small print (owner, 2026-11-30).
            <Button onPress={onEnd} size="sm" variant="secondary">
              End
            </Button>
          ) : null}
          {about && tip ? <InfoTip content={tip} label={about} placement="bottom" /> : null}
        </span>
        {listening ? (
          <div className="ses-composer__send">
            <Button onPress={onCancel} size="md" variant="ghost">
              Cancel
            </Button>
            <Button
              aria-label="Stop and send"
              className="ses-composer__stop"
              onPress={onStop}
              size="md"
              variant="primary"
            >
              <HugeiconsIcon icon={StopIcon} size={18} strokeWidth={2} />
              Stop
            </Button>
          </div>
        ) : (
          <div className="ses-composer__send">
            {voice ? (
              <Button
                aria-label="Say it"
                isDisabled={isDisabled}
                isIconOnly
                onPress={onMic}
                size="md"
                variant="ghost"
              >
                <HugeiconsIcon icon={Mic01Icon} size={20} strokeWidth={1.8} />
              </Button>
            ) : null}
            <Button
              aria-label="Send"
              isDisabled={!canSend}
              isIconOnly
              onPress={() => onSend?.(typed.trim())}
              size="md"
              variant="primary"
            >
              <HugeiconsIcon icon={ArrowUp02Icon} size={20} strokeWidth={2.2} />
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
