import { Button, ComboBox, Input, Label, ListBox, Modal, Spinner } from "@heroui/react";
import { VolumeHighIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import type { BuddyAvatarChoice } from "../../shared/buddy/avatar";
import { BuddyAvatar } from "../../shared/buddy/BuddyAvatar";
import { BuddyAvatarPicker } from "../../shared/buddy/BuddyAvatarPicker";
import { DEFAULT_VOICE } from "./settings";
import { allTimeZones, type TimeZoneView, zoneDayWords, zoneLabel } from "./time-zone";

/**
 * The shell the three pickers share: a small dialog with a title, the
 * picker, and Cancel beside the one button that keeps the choice.
 * Nothing changes until that button is pressed.
 */
function PickerDialog({
  isOpen,
  onOpenChange,
  title,
  confirm,
  onConfirm,
  isDisabled,
  isPending,
  children,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  confirm: string;
  onConfirm: () => void;
  isDisabled?: boolean;
  isPending?: boolean;
  children: ReactNode;
}) {
  return (
    <Modal isOpen={isOpen} onOpenChange={onOpenChange}>
      <Modal.Backdrop>
        <Modal.Container placement="center" size="md">
          <Modal.Dialog aria-label={title} className="set-picker">
            <Modal.CloseTrigger />
            <Modal.Heading className="setup-modal__title">{title}</Modal.Heading>
            {isOpen ? children : null}
            <div className="set-picker__actions">
              <Button slot="close" variant="ghost">
                Cancel
              </Button>
              <Button
                isDisabled={isDisabled}
                isPending={isPending}
                onPress={onConfirm}
                variant="primary"
              >
                {confirm}
              </Button>
            </div>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}

/** Buddy's avatar: the picker from onboarding, Eri first (PRD 9.15). */
export function AvatarDialog({
  isOpen,
  onOpenChange,
  value,
  onChange,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  value: BuddyAvatarChoice;
  onChange: (avatar: BuddyAvatarChoice) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    if (isOpen) setDraft(value);
  }, [isOpen, value]);
  return (
    <PickerDialog
      confirm="Use this avatar"
      isOpen={isOpen}
      onConfirm={() => {
        onChange(draft);
        onOpenChange(false);
      }}
      onOpenChange={onOpenChange}
      title="Buddy's avatar"
    >
      <BuddyAvatar avatar={draft} className="set-picker__face" size={88} />
      <BuddyAvatarPicker onChange={setDraft} value={draft} />
    </PickerDialog>
  );
}

/** A voice's name as the list shows it: the model's own name, capitalised. */
export function voiceName(voice: string): string {
  if (voice === DEFAULT_VOICE) return "Default";
  const words = voice.replace(/[_-]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Where the voice list is: the model has to be loaded to name its voices. */
export type VoiceListState =
  | { status: "loading" }
  | { status: "ready"; voices: readonly string[] }
  | { status: "missing" };

/**
 * Buddy's voice: choosing a voice plays it, like picking a ringtone, so
 * there is no second button on every row. The list has a fixed height.
 */
export function VoiceDialog({
  isOpen,
  onOpenChange,
  value,
  list,
  playing,
  onChange,
  onPreview,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  value: string;
  /** The voices the model on this computer can speak with. */
  list: VoiceListState;
  /** The voice whose preview is being prepared or played. */
  playing?: string;
  onChange: (voice: string) => void;
  /** Speak a short line in this voice. */
  onPreview?: (voice: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => {
    if (isOpen) setDraft(value);
  }, [isOpen, value]);
  return (
    <PickerDialog
      confirm="Use this voice"
      isDisabled={list.status !== "ready"}
      isOpen={isOpen}
      onConfirm={() => {
        onChange(draft);
        onOpenChange(false);
      }}
      onOpenChange={onOpenChange}
      title="Buddy's voice"
    >
      {list.status === "ready" ? (
        <ListBox
          aria-label="Buddy's voice"
          className="set-voices"
          disallowEmptySelection
          onSelectionChange={(keys) => {
            if (keys === "all") return;
            const next = [...keys][0];
            if (next === undefined) return;
            setDraft(String(next));
            onPreview?.(String(next));
          }}
          selectedKeys={[draft]}
          selectionMode="single"
        >
          {list.voices.map((voice) => (
            <ListBox.Item
              className="set-voices__item"
              data-playing={playing === voice || undefined}
              id={voice}
              key={voice}
              textValue={voiceName(voice)}
            >
              <span className="set-voices__play">
                <HugeiconsIcon
                  aria-hidden="true"
                  icon={VolumeHighIcon}
                  size={18}
                  strokeWidth={1.9}
                />
              </span>
              <Label>{voiceName(voice)}</Label>
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      ) : (
        <p className="set-voices set-voices--wait" role="status">
          {list.status === "loading" ? (
            <>
              <Spinner color="current" size="sm" />
              Getting Buddy&apos;s voices…
            </>
          ) : (
            "Buddy's voice isn't on this computer yet. Download it under Models and storage."
          )}
        </p>
      )}
    </PickerDialog>
  );
}

/**
 * Changing the recorded time zone (PRD 9.15): search for a city, and read
 * the two facts that matter before confirming: it applies from tomorrow,
 * and when the next change will be allowed.
 */
export function TimeZoneDialog({
  isOpen,
  onOpenChange,
  view,
  error,
  busy = false,
  onChange,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  view: TimeZoneView;
  /** The change was refused or couldn't be sent. */
  error?: string;
  busy?: boolean;
  onChange: (zone: string) => void;
}) {
  const [zone, setZone] = useState<string | null>(view.zone);
  useEffect(() => {
    if (isOpen) setZone(view.zone);
  }, [isOpen, view.zone]);
  const zones = useMemo(() => {
    const at = Date.now();
    return allTimeZones().map((id) => ({ id, ...zoneLabel(id, at) }));
  }, []);
  return (
    <PickerDialog
      confirm="Change time zone"
      isDisabled={!zone || zone === view.zone}
      isOpen={isOpen}
      isPending={busy}
      onConfirm={() => {
        if (zone) onChange(zone);
      }}
      onOpenChange={onOpenChange}
      title="Time zone"
    >
      <ComboBox
        aria-label="Time zone"
        className="set-zone"
        fullWidth
        menuTrigger="focus"
        onSelectionChange={(key) => setZone(key === null ? null : String(key))}
        selectedKey={zone}
      >
        <ComboBox.InputGroup>
          <Input placeholder="Search for a city" />
          <ComboBox.Trigger />
        </ComboBox.InputGroup>
        <ComboBox.Popover>
          <ListBox>
            {zones.map(({ id, city, region, offset }) => (
              <ListBox.Item id={id} key={id} textValue={`${city}, ${region}`}>
                <Label>{city}</Label>
                <span className="set-voices__tone">
                  {region ? `${region} · ` : ""}
                  {offset}
                </span>
                <ListBox.ItemIndicator />
              </ListBox.Item>
            ))}
          </ListBox>
        </ComboBox.Popover>
      </ComboBox>
      <p aria-live="polite" className="set-picker__note" data-error={Boolean(error) || undefined}>
        {error ??
          `Applies from tomorrow. The next change is after ${zoneDayWords(view.nextAfterChange, view.zoneInForce)}.`}
      </p>
    </PickerDialog>
  );
}
