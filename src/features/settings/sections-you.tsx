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
import { useEffect, useState } from "react";
import {
  type BuddyAvatarChoice,
  buddyAvatarFromProfile,
  DEFAULT_BUDDY_NAME,
} from "../../shared/buddy/avatar";
import { BuddyAvatar } from "../../shared/buddy/BuddyAvatar";
import { NoticeDialog } from "../../shared/NoticeDialog";
import { BUDDY_USER_NAME_MAX, type BuddyProfile } from "../auth/buddy-profile";
import { ChoiceRow, DurationPicker } from "../session-setup/SetupControls";
import { MODES } from "../session-setup/setup";
import { Segmented, SettingGroup, SettingRow, Toggle } from "./parts";
import {
  AvatarDialog,
  TimeZoneDialog,
  VoiceDialog,
  type VoiceListState,
  voiceName,
} from "./pickers";
import { EXTENSION_MINUTES_MAX, type Settings } from "./settings";
import { type TimeZoneView, zoneDayWords, zoneWords } from "./time-zone";
import { SETTINGS_TIPS, timeZoneTip } from "./tips";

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
 * button that would be refused. A change made today waits for tomorrow,
 * and the row says that too.
 */
export function TimeZoneSection({
  view,
  intervalDays,
  offline = false,
  error,
  busy = false,
  onChange,
}: {
  view: TimeZoneView;
  /** `VITE_TIME_ZONE_CHANGE_DAYS`, for the tip. */
  intervalDays: number;
  /** Changing it records a time, so it pauses offline (PRD 9.18). */
  offline?: boolean;
  error?: string;
  /** The change is being saved. */
  busy?: boolean;
  /** Resolves true when the change went through, so the dialog can close. */
  onChange?: (zone: string) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const locked = view.lockedUntil !== null;
  const hint = view.pending
    ? `Applies from tomorrow. Today still counts in ${zoneWords(view.zoneInForce)}.`
    : locked && view.lockedUntil !== null
      ? `You can change it again from ${zoneDayWords(view.lockedUntil, view.zoneInForce)}`
      : offline
        ? "Changing it waits until you're back online"
        : undefined;
  return (
    <SettingGroup icon={Globe02Icon} id="time-zone" title="Time zone">
      <SettingRow
        about="the time zone"
        hint={hint}
        label={zoneWords(view.zone)}
        tip={timeZoneTip(intervalDays)}
      >
        <Button isDisabled={locked || offline} onPress={() => setOpen(true)} variant="secondary">
          Change
        </Button>
      </SettingRow>
      <TimeZoneDialog
        busy={busy}
        error={error}
        isOpen={open}
        onChange={(zone) => {
          void onChange?.(zone).then((changed) => {
            if (changed) setOpen(false);
          });
        }}
        onOpenChange={setOpen}
        view={view}
      />
    </SettingGroup>
  );
}

const SPEEDS = [
  { id: "slower", label: "Slower" },
  { id: "normal", label: "Normal" },
  { id: "faster", label: "Faster" },
] as const;

/** A pause in typing this long saves the name. */
const NAME_SAVE_MS = 700;

export function BuddySection({
  settings,
  onChange,
  profile,
  onProfileChange,
  voices,
  playing,
  onVoicesWanted,
  onPreview,
  voiceMissing = false,
  onSetUpVoice,
}: SectionProps & {
  /** The name Buddy uses and Buddy's avatar (`users/{uid}.buddy`). */
  profile: BuddyProfile;
  /** One part of the profile changed; the rest is whatever was chosen last. */
  onProfileChange: (change: Partial<BuddyProfile>) => void;
  voices: VoiceListState;
  /** The voice whose preview is playing. */
  playing?: string;
  /** The voice picker opened: the list needs the model. */
  onVoicesWanted?: () => void;
  onPreview?: (voice: string) => void;
  /**
   * Buddy's voice model isn't on this computer (its download was skipped):
   * turning speech on explains that and goes to the download step.
   */
  voiceMissing?: boolean;
  onSetUpVoice?: () => void;
}) {
  const [open, setOpen] = useState<"avatar" | "voice" | undefined>();
  const [needsVoice, setNeedsVoice] = useState(false);
  const stored = profile.userName === DEFAULT_BUDDY_NAME ? "" : profile.userName;
  const [name, setName] = useState(stored);
  const silent = !settings.speaksAloud;
  const avatar: BuddyAvatarChoice = buddyAvatarFromProfile(profile.avatar);

  // A save from another device, or the first read, replaces what is shown.
  useEffect(() => setName(stored), [stored]);

  function commitName(value: string) {
    const userName = value.trim() || DEFAULT_BUDDY_NAME;
    if (userName !== profile.userName) onProfileChange({ userName });
  }

  // The name saves after a pause in typing, and at once when focus leaves.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only the typed name restarts the timer
  useEffect(() => {
    if (name === stored) return;
    const timer = setTimeout(() => commitName(name), NAME_SAVE_MS);
    return () => clearTimeout(timer);
  }, [name]);

  return (
    <SettingGroup icon={ChatBotIcon} id="buddy" title="You and Buddy">
      <SettingRow label="Your name" labelId="set-name" tip={SETTINGS_TIPS.yourName}>
        <TextField aria-labelledby="set-name" className="set-name">
          <Input
            autoComplete="given-name"
            maxLength={BUDDY_USER_NAME_MAX}
            onBlur={() => commitName(name)}
            onChange={(event) => setName(event.target.value)}
            placeholder={DEFAULT_BUDDY_NAME}
            value={name}
          />
        </TextField>
      </SettingRow>
      <SettingRow label="Buddy's avatar" tip={SETTINGS_TIPS.avatar}>
        <BuddyAvatar avatar={avatar} size={44} />
        <Button onPress={() => setOpen("avatar")} variant="secondary">
          Change
        </Button>
      </SettingRow>
      <SettingRow label="Buddy speaks aloud">
        <Toggle
          label="Buddy speaks aloud"
          onChange={(speaksAloud) => {
            if (speaksAloud && voiceMissing && onSetUpVoice) setNeedsVoice(true);
            else onChange({ speaksAloud });
          }}
          value={settings.speaksAloud}
        />
        <NoticeDialog
          confirm="Download"
          isOpen={needsVoice}
          onConfirm={() => onSetUpVoice?.()}
          onOpenChange={setNeedsVoice}
          title="Buddy's voice needs a download"
        >
          <p>
            For Buddy to talk, its voice model (66 MB) has to be on this computer. Download takes
            you to that step; you come back to the app when it is done.
          </p>
        </NoticeDialog>
      </SettingRow>
      <SettingRow label="Buddy's voice" off={silent}>
        <span className="set-value">
          <HugeiconsIcon aria-hidden="true" icon={VolumeHighIcon} size={18} strokeWidth={1.9} />
          {voiceName(settings.voice)}
        </span>
        <Button
          isDisabled={silent}
          onPress={() => {
            onVoicesWanted?.();
            setOpen("voice");
          }}
          variant="secondary"
        >
          Change
        </Button>
      </SettingRow>
      <SettingRow label="Voice speed" off={silent} tip={SETTINGS_TIPS.voiceSpeed} wide>
        <Segmented
          isDisabled={silent}
          label="Voice speed"
          onChange={(voiceSpeed) => onChange({ voiceSpeed })}
          options={SPEEDS}
          value={settings.voiceSpeed}
        />
      </SettingRow>
      <SettingRow label="Show Buddy's words while it speaks" tip={SETTINGS_TIPS.showWords}>
        <Toggle
          label="Show Buddy's words while it speaks"
          onChange={(captions) => onChange({ captions })}
          value={settings.captions}
        />
      </SettingRow>
      <AvatarDialog
        isOpen={open === "avatar"}
        onChange={(next) =>
          onProfileChange({
            avatar:
              next.kind === "eri"
                ? { kind: "eri" }
                : { kind: "dicebear", style: next.style, seed: next.seed },
          })
        }
        onOpenChange={(next) => setOpen(next ? "avatar" : undefined)}
        value={avatar}
      />
      <VoiceDialog
        isOpen={open === "voice"}
        list={voices}
        onChange={(voice) => onChange({ voice })}
        onOpenChange={(next) => setOpen(next ? "voice" : undefined)}
        onPreview={onPreview}
        playing={playing}
        value={settings.voice}
      />
    </SettingGroup>
  );
}

const TRACKS = [
  { id: "lounge", label: "Lounge" },
  { id: "trio", label: "Trio" },
  { id: "guitar", label: "Guitar" },
] as const;

/** What a new session starts from (PRD 9.15): the pickers are session setup's own. */
export function SessionDefaultsSection({
  settings,
  onChange,
  maxMinutes,
  pipSupported = true,
}: SectionProps & {
  maxMinutes: number;
  /** Whether this browser can open Buddy's window (Document Picture-in-Picture). */
  pipSupported?: boolean;
}) {
  return (
    <SettingGroup icon={Timer02Icon} id="sessions" title="Session defaults">
      <SettingRow label="Mode" tip={SETTINGS_TIPS.mode} wide>
        <ChoiceRow
          label="Default mode"
          onChange={(defaultMode) => onChange({ defaultMode })}
          options={MODES}
          value={settings.defaultMode}
        />
      </SettingRow>
      <SettingRow label="How long" tip={SETTINGS_TIPS.howLong} wide>
        <DurationPicker
          maxMinutes={maxMinutes}
          minutes={Math.min(settings.defaultMinutes, maxMinutes)}
          onChange={(defaultMinutes) => onChange({ defaultMinutes })}
        />
      </SettingRow>
      <SettingRow label="More time" tip={SETTINGS_TIPS.moreTime} wide>
        <DurationPicker
          label="More time"
          maxMinutes={Math.min(maxMinutes, EXTENSION_MINUTES_MAX)}
          minutes={settings.extensionMinutes}
          onChange={(extensionMinutes) => onChange({ extensionMinutes })}
        />
      </SettingRow>
      <SettingRow
        hint={pipSupported ? undefined : "Not available in this browser"}
        label="Open picture-in-picture automatically"
        off={!pipSupported}
        tip={SETTINGS_TIPS.autoPip}
      >
        <Toggle
          isDisabled={!pipSupported}
          label="Open picture-in-picture automatically"
          onChange={(autoPip) => onChange({ autoPip })}
          value={pipSupported && settings.autoPip}
        />
      </SettingRow>
      <SettingRow label="Calming music">
        <Slider
          aria-label="Music volume"
          className="set-volume"
          isDisabled={!settings.music}
          maxValue={100}
          minValue={0}
          onChange={(value) => onChange({ musicVolume: Math.round(value as number) })}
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
      <SettingRow label="Track" off={!settings.music} wide>
        <Segmented
          isDisabled={!settings.music}
          label="Music track"
          onChange={(musicTrack) => onChange({ musicTrack })}
          options={TRACKS}
          value={settings.musicTrack}
        />
      </SettingRow>
    </SettingGroup>
  );
}
