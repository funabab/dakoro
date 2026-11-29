import { Button, Spinner, TextArea } from "@heroui/react";
import { ArrowUp02Icon, Mic01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ReactNode, Ref } from "react";

/**
 * The goal composer: the dashboard's main element, built like an agent
 * chat box because goals can be long (owner, round 3). The field grows
 * with the text, Enter starts and Shift+Enter adds a line. The actions
 * live inside it. The mic only exists when on-device recognition does
 * (PRD 9.8).
 */
export function Composer({
  value,
  onChange,
  onSubmit,
  label,
  placeholder,
  submitLabel = "Start session",
  disabled = false,
  busy = false,
  voice = false,
  tools,
  action,
  children,
  inputRef,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  /** Accessible name of the field. */
  label: string;
  placeholder: string;
  submitLabel?: string;
  disabled?: boolean;
  /** Starting: the models are loading (PRD 9.10). */
  busy?: boolean;
  voice?: boolean;
  /** Controls at the bar's left edge. */
  tools?: ReactNode;
  /** Replaces the round send button, e.g. with a labelled one. */
  action?: ReactNode;
  /** Rows between the field and the bar. */
  children?: ReactNode;
  inputRef?: Ref<HTMLTextAreaElement>;
}) {
  const canSubmit = value.trim().length > 0 && !disabled && !busy;
  return (
    <form
      className="composer"
      data-disabled={disabled || undefined}
      onSubmit={(event) => {
        event.preventDefault();
        if (canSubmit) onSubmit();
      }}
    >
      <TextArea
        aria-label={label}
        className="composer__field"
        disabled={disabled}
        name="goal"
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          event.currentTarget.form?.requestSubmit();
        }}
        placeholder={placeholder}
        ref={inputRef}
        rows={1}
        value={value}
      />
      {children}
      <div className="composer__bar">
        <div className="composer__tools">{tools}</div>
        {voice ? (
          <Button aria-label="Say your goal" isDisabled={disabled} isIconOnly variant="ghost">
            <HugeiconsIcon icon={Mic01Icon} size={20} strokeWidth={1.9} />
          </Button>
        ) : null}
        {action ?? (
          <Button
            aria-label={busy ? "Getting Buddy ready" : submitLabel}
            className="composer__send"
            isDisabled={!canSubmit && !busy}
            isIconOnly
            isPending={busy}
            type="submit"
            variant="primary"
          >
            {busy ? (
              <Spinner color="current" size="sm" />
            ) : (
              <HugeiconsIcon icon={ArrowUp02Icon} size={22} strokeWidth={2.4} />
            )}
          </Button>
        )}
      </div>
    </form>
  );
}
