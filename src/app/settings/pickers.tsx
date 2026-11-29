import { Button, ComboBox, Input, Label, ListBox, Modal } from "@heroui/react";
import { VolumeHighIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { type ReactNode, useEffect, useState } from "react";
import type { BuddyAvatarChoice } from "../buddy/avatar";
import { BuddyAvatar } from "../buddy/BuddyAvatar";
import { BuddyAvatarPicker } from "../buddy/BuddyAvatarPicker";
import { type TimeZoneState, VOICES } from "./types";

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
  children,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  confirm: string;
  onConfirm: () => void;
  isDisabled?: boolean;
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
              <Button isDisabled={isDisabled} onPress={onConfirm} variant="primary">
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

/**
 * Buddy's voice: choosing a voice plays it, like picking a ringtone, so
 * there is no second button on every row. The list has a fixed height.
 */
export function VoiceDialog({
  isOpen,
  onOpenChange,
  value,
  onChange,
  onPreview,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  value: string;
  onChange: (voice: string) => void;
  /** Speak a short line in this voice. */
  onPreview?: (voice: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const [playing, setPlaying] = useState<string>();
  useEffect(() => {
    if (isOpen) setDraft(value);
  }, [isOpen, value]);
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => setPlaying(undefined), 2400);
    return () => clearTimeout(timer);
  }, [playing]);
  return (
    <PickerDialog
      confirm="Use this voice"
      isOpen={isOpen}
      onConfirm={() => {
        onChange(draft);
        onOpenChange(false);
      }}
      onOpenChange={onOpenChange}
      title="Buddy's voice"
    >
      <ListBox
        aria-label="Buddy's voice"
        className="set-voices"
        disallowEmptySelection
        onSelectionChange={(keys) => {
          if (keys === "all") return;
          const next = [...keys][0];
          if (next === undefined) return;
          setDraft(String(next));
          setPlaying(String(next));
          onPreview?.(String(next));
        }}
        selectedKeys={[draft]}
        selectionMode="single"
      >
        {VOICES.map((voice) => (
          <ListBox.Item
            className="set-voices__item"
            data-playing={playing === voice.id || undefined}
            id={voice.id}
            key={voice.id}
            textValue={`${voice.name}, ${voice.tone}`}
          >
            <span className="set-voices__play">
              <HugeiconsIcon aria-hidden="true" icon={VolumeHighIcon} size={18} strokeWidth={1.9} />
            </span>
            <Label>{voice.name}</Label>
            <span className="set-voices__tone">{voice.tone}</span>
            <ListBox.ItemIndicator />
          </ListBox.Item>
        ))}
      </ListBox>
    </PickerDialog>
  );
}

function zoneLabel(zone: string) {
  const [region, ...rest] = zone.split("/");
  const city = (rest.at(-1) ?? region ?? zone).replaceAll("_", " ");
  let offset = "";
  try {
    offset =
      new Intl.DateTimeFormat("en-GB", { timeZone: zone, timeZoneName: "shortOffset" })
        .formatToParts(new Date("2026-11-29T12:00:00Z"))
        .find((part) => part.type === "timeZoneName")?.value ?? "";
  } catch {
    offset = "";
  }
  return { city, region: rest.length > 0 ? (region ?? "") : "", offset };
}

/** A zone as the page shows it: "Lagos · GMT+1". */
export function zoneWords(zone: string) {
  const { city, offset } = zoneLabel(zone);
  return offset ? `${city} · ${offset}` : city;
}

const ZONES: readonly string[] =
  typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];

/**
 * Changing the recorded time zone (PRD 9.15): search for a city, and read
 * the two facts that matter before confirming: it applies from tomorrow,
 * and when the next change will be allowed.
 */
export function TimeZoneDialog({
  isOpen,
  onOpenChange,
  state,
  error,
  onChange,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  state: TimeZoneState;
  /** The change was refused or couldn't be sent. */
  error?: string;
  onChange: (zone: string) => void;
}) {
  const [zone, setZone] = useState<string | null>(state.zone);
  useEffect(() => {
    if (isOpen) setZone(state.zone);
  }, [isOpen, state.zone]);
  return (
    <PickerDialog
      confirm="Change time zone"
      isDisabled={!zone || zone === state.zone}
      isOpen={isOpen}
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
            {ZONES.map((id) => {
              const { city, region, offset } = zoneLabel(id);
              return (
                <ListBox.Item id={id} key={id} textValue={`${city}, ${region}`}>
                  <Label>{city}</Label>
                  <span className="set-voices__tone">
                    {region} · {offset}
                  </span>
                  <ListBox.ItemIndicator />
                </ListBox.Item>
              );
            })}
          </ListBox>
        </ComboBox.Popover>
      </ComboBox>
      <p aria-live="polite" className="set-picker__note" data-error={Boolean(error) || undefined}>
        {error ?? `Applies from tomorrow. The next change is after ${state.nextAfterChange}.`}
      </p>
    </PickerDialog>
  );
}
