import { Button, Input, Slider, TextField } from "@heroui/react";
import {
  ChatBotIcon,
  ComputerIcon,
  Globe02Icon,
  Moon02Icon,
  PaintBoardIcon,
  Sun03Icon,
  Timer02Icon,
  VolumeHighIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState } from "react";
import { DEFAULT_BUDDY_NAME } from "../buddy/avatar";
import { BuddyAvatar } from "../buddy/BuddyAvatar";
import { ChoiceRow, DurationPicker } from "../session-setup/SetupControls";
import { MODES } from "../session-setup/setup";
import { TIPS } from "../shell/tips";
import { Segmented, SettingGroup, SettingRow, Toggle } from "./parts";
import { AvatarDialog, TimeZoneDialog, VoiceDialog, zoneWords } from "./pickers";
import { type Settings, type TimeZoneState, VOICES } from "./types";

export interface SectionProps {
  settings: Settings;
  onChange: (change: Partial<Settings>) => void;
}

const THEMES = [
  { id: "system", label: "System", icon: ComputerIcon },
  { id: "light", label: "Light", icon: Sun03Icon },
  { id: "dark", label: "Dark", icon: Moon02Icon },
] as const;

/** The only place the theme changes (owner, round 4). */
export function AppearanceSection({ settings, onChange }: SectionProps) {
  return (
    <SettingGroup icon={PaintBoardIcon} id="appearance" title="Appearance">
      <SettingRow label="Theme" wide>
        <Segmented
          label="Theme"
          onChange={(theme) => onChange({ theme })}
          options={THEMES}
          value={settings.theme}
        />
      </SettingRow>
      <SettingRow hint="Calms Buddy's emoji and award celebrations" label="Reduce motion">
        <Segmented
          label="Reduce motion"
          onChange={(reduceMotion) => onChange({ reduceMotion })}
          options={[
            { id: "system", label: "System" },
            { id: "always", label: "Always" },
          ]}
          value={settings.reduceMotion}
        />
      </SettingRow>
    </SettingGroup>
  );
}

/**
 * The recorded time zone (PRD 9.15). It can change once per interval, so
 * the row says when the next change is allowed instead of offering a
 * button that would be refused.
 */
export function TimeZoneSection({
  state,
  offline = false,
  error,
  startOpen = false,
  onChange,
}: {
  state: TimeZoneState;
  /** Changing it records a time, so it pauses offline (PRD 9.18). */
  offline?: boolean;
  error?: string;
  /** Open the dialog at once (previews). */
  startOpen?: boolean;
  onChange?: (zone: string) => void;
}) {
  const [open, setOpen] = useState(startOpen);
  const locked = Boolean(state.lockedUntil);
  return (
    <SettingGroup icon={Globe02Icon} id="time-zone" title="Time zone">
      <SettingRow
        hint={locked ? `You can change it again from ${state.lockedUntil}` : undefined}
        about="the time zone"
        label={zoneWords(state.zone)}
        tip={TIPS.timeZone}
      >
        <Button isDisabled={locked || offline} onPress={() => setOpen(true)} variant="secondary">
          Change
        </Button>
      </SettingRow>
      <TimeZoneDialog
        error={error}
        isOpen={open}
        onChange={(zone) => {
          onChange?.(zone);
          if (!error) setOpen(false);
        }}
        onOpenChange={setOpen}
        state={state}
      />
    </SettingGroup>
  );
}

const SPEEDS = [
  { id: "slower", label: "Slower" },
  { id: "normal", label: "Normal" },
  { id: "faster", label: "Faster" },
] as const;

/** Long enough for a name, short enough for the dashboard's greeting. */
const NAME_MAX = 24;

export function BuddySection({
  settings,
  onChange,
  picker,
}: SectionProps & {
  /** Open one of the pickers at once (previews). */
  picker?: "avatar" | "voice";
}) {
  const [open, setOpen] = useState<"avatar" | "voice" | undefined>(picker);
  const voice = VOICES.find((item) => item.id === settings.voice) ?? VOICES[0];
  const silent = !settings.speaksAloud;
  return (
    <SettingGroup icon={ChatBotIcon} id="buddy" title="You and Buddy">
      <SettingRow label="Your name" labelId="set-name" tip={TIPS.yourName}>
        <TextField aria-labelledby="set-name" className="set-name">
          <Input
            autoComplete="given-name"
            maxLength={NAME_MAX}
            onChange={(event) => onChange({ name: event.target.value })}
            placeholder={DEFAULT_BUDDY_NAME}
            value={settings.name}
          />
        </TextField>
      </SettingRow>
      <SettingRow label="Buddy's avatar" tip={TIPS.avatar}>
        <BuddyAvatar avatar={settings.avatar} size={44} />
        <Button onPress={() => setOpen("avatar")} variant="secondary">
          Change
        </Button>
      </SettingRow>
      <SettingRow label="Buddy speaks aloud">
        <Toggle
          label="Buddy speaks aloud"
          onChange={(speaksAloud) => onChange({ speaksAloud })}
          value={settings.speaksAloud}
        />
      </SettingRow>
      <SettingRow label="Buddy's voice" off={silent}>
        <span className="set-value">
          <HugeiconsIcon aria-hidden="true" icon={VolumeHighIcon} size={18} strokeWidth={1.9} />
          {voice?.name}
        </span>
        <Button isDisabled={silent} onPress={() => setOpen("voice")} variant="secondary">
          Change
        </Button>
      </SettingRow>
      <SettingRow label="Voice speed" off={silent} tip={TIPS.voiceSpeed} wide>
        <Segmented
          isDisabled={silent}
          label="Voice speed"
          onChange={(voiceSpeed) => onChange({ voiceSpeed })}
          options={SPEEDS}
          value={settings.voiceSpeed}
        />
      </SettingRow>
      <SettingRow label="Show Buddy's words while it speaks" tip={TIPS.showWords}>
        <Toggle
          label="Show Buddy's words while it speaks"
          onChange={(showWords) => onChange({ showWords })}
          value={settings.showWords}
        />
      </SettingRow>
      <AvatarDialog
        isOpen={open === "avatar"}
        onChange={(avatar) => onChange({ avatar })}
        onOpenChange={(next) => setOpen(next ? "avatar" : undefined)}
        value={settings.avatar}
      />
      <VoiceDialog
        isOpen={open === "voice"}
        onChange={(next) => onChange({ voice: next })}
        onOpenChange={(next) => setOpen(next ? "voice" : undefined)}
        value={settings.voice}
      />
    </SettingGroup>
  );
}

/** What a new session starts from (PRD 9.15): the pickers are session setup's own. */
export function SessionDefaultsSection({
  settings,
  onChange,
  maxMinutes,
}: SectionProps & { maxMinutes: number }) {
  return (
    <SettingGroup icon={Timer02Icon} id="sessions" title="Session defaults">
      <SettingRow label="Mode" tip={TIPS.mode} wide>
        <ChoiceRow
          label="Default mode"
          onChange={(mode) => onChange({ mode })}
          options={MODES}
          value={settings.mode}
        />
      </SettingRow>
      <SettingRow label="How long" tip={TIPS.howLong} wide>
        <DurationPicker
          maxMinutes={maxMinutes}
          minutes={settings.minutes}
          onChange={(minutes) => onChange({ minutes })}
        />
      </SettingRow>
      <SettingRow label="More time" tip={TIPS.moreTime} wide>
        <DurationPicker
          maxMinutes={maxMinutes}
          minutes={settings.extension}
          onChange={(extension) => onChange({ extension })}
        />
      </SettingRow>
      <SettingRow label="Open picture-in-picture automatically" tip={TIPS.autoPip}>
        <Toggle
          label="Open picture-in-picture automatically"
          onChange={(autoPip) => onChange({ autoPip })}
          value={settings.autoPip}
        />
      </SettingRow>
      <SettingRow label="Calming music">
        <Slider
          aria-label="Music volume"
          className="set-volume"
          isDisabled={!settings.music}
          maxValue={100}
          minValue={0}
          onChange={(value) => onChange({ musicVolume: value as number })}
          value={settings.musicVolume}
        >
          <Slider.Track>
            <Slider.Fill />
            <Slider.Thumb />
          </Slider.Track>
        </Slider>
        <Toggle
          label="Calming music"
          onChange={(music) => onChange({ music })}
          value={settings.music}
        />
      </SettingRow>
    </SettingGroup>
  );
}
