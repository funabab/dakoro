import { Button, Chip, NumberField, Spinner } from "@heroui/react";
import {
  AiBrain01Icon,
  CloudUploadIcon,
  CpuIcon,
  Image01Icon,
  Mic01Icon,
  Note01Icon,
  Notification03Icon,
  SecurityCheckIcon,
  TextIcon,
  Tick02Icon,
  UserCircleIcon,
  VolumeHighIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ConfirmDialog } from "../../shared/ConfirmDialog";
import { NoticeDialog } from "../../shared/NoticeDialog";
import { GoogleG } from "../auth/GoogleG";
import { Segmented, SettingGroup, SettingRow, Toggle } from "./parts";
import type { SectionProps } from "./sections-you";
import { UNLOAD_AFTER_MINUTES_MAX } from "./settings";
import { READER_TIPS, SETTINGS_TIPS } from "./tips";
import type { Account, ModelState, NotificationStatus } from "./types";

const NOTIFY: Record<
  NotificationStatus,
  { chip: string; color: "success" | "default" | "danger"; hint: string }
> = {
  on: { chip: "On", color: "success", hint: "Buddy can reach you outside this tab" },
  off: { chip: "Off", color: "default", hint: "Buddy can only reach you in this tab" },
  blocked: {
    chip: "Blocked",
    color: "danger",
    hint: "Allow them for this site in Chrome's address bar",
  },
  unsupported: {
    chip: "Not available",
    color: "default",
    hint: "This browser can't show notifications",
  },
};

/** Notifications are optional (owner): a status, a test and the sound. */
export function NotificationsSection({
  settings,
  onChange,
  status,
  asking = false,
  onTurnOn,
  onTest,
}: SectionProps & {
  status: NotificationStatus;
  /** The browser is asking for the permission. */
  asking?: boolean;
  onTurnOn?: () => void;
  onTest?: () => void;
}) {
  const [sent, setSent] = useState(false);
  useEffect(() => {
    if (!sent) return;
    const timer = setTimeout(() => setSent(false), 2400);
    return () => clearTimeout(timer);
  }, [sent]);
  const state = NOTIFY[status];
  return (
    <SettingGroup icon={Notification03Icon} id="notifications" title="Notifications">
      <SettingRow hint={state.hint} label="Notifications" tip={SETTINGS_TIPS.notifications} wide>
        <Chip className="set-status" color={state.color} size="sm" variant="soft">
          {state.chip}
        </Chip>
        {status === "off" ? (
          <Button className="set-fixed" isPending={asking} onPress={onTurnOn} variant="secondary">
            Turn on
          </Button>
        ) : (
          <Button
            aria-label="Send a test notification"
            className="set-fixed"
            isDisabled={status !== "on"}
            onPress={() => {
              setSent(true);
              onTest?.();
            }}
            variant="secondary"
          >
            {sent ? (
              <>
                <HugeiconsIcon icon={Tick02Icon} size={18} strokeWidth={2.2} />
                Sent
              </>
            ) : (
              "Send a test"
            )}
          </Button>
        )}
      </SettingRow>
      <SettingRow label="Notification sound" off={status !== "on"}>
        <Toggle
          isDisabled={status !== "on"}
          label="Notification sound"
          onChange={(notificationSound) => onChange({ notificationSound })}
          value={settings.notificationSound}
        />
      </SettingRow>
    </SettingGroup>
  );
}

const MODEL_ICONS: Record<ModelState["id"], IconSvgElement> = {
  nano: AiBrain01Icon,
  voice: VolumeHighIcon,
  speech: Mic01Icon,
};

const MODEL_STATUS: Record<ModelState["status"], string> = {
  checking: "Checking",
  ready: "On this computer",
  missing: "Not downloaded",
  downloading: "Downloading",
  failed: "Download failed",
  unsupported: "Not available in this browser",
  off: "Turned off",
};

/** A model whose setup step Settings can send the person back to. */
export type SetUpModel = "nano" | "voice" | "speech";

const SET_UP: Record<SetUpModel, { title: string; body: string; confirm: string }> = {
  nano: {
    title: "Set up Gemini Nano?",
    body: "Gemini Nano is Chrome's built-in AI. With it, Buddy reads your screen on this computer, the words on it are no longer sent to the cloud, and Buddy can talk with you about your plan. It is a download of several gigabytes. Continue reloads Dakoro and takes you to that step.",
    confirm: "Continue",
  },
  voice: {
    title: "Buddy's voice needs a download",
    body: "For Buddy to talk, its voice model (66 MB) has to be on this computer. Download takes you to that step; you come back to the app when it is done.",
    confirm: "Download",
  },
  speech: {
    title: "Voice input needs Chrome's speech pack",
    body: "To talk to Buddy instead of typing, Chrome's speech pack has to be installed on this computer. Install takes you to that step; you come back to the app when it is done.",
    confirm: "Install",
  },
};

/** What a model's button does, when it has one. */
function modelAction(model: ModelState): { label: string; name: string } | null {
  if (model.status === "missing") return { label: "Download", name: `Download ${model.name}` };
  if (model.status === "failed") {
    return { label: "Try again", name: `Try downloading ${model.name}` };
  }
  if (model.status === "off") return { label: "Turn on", name: `Turn on ${model.name}` };
  return null;
}

/**
 * When the models load and unload, and the status of each on-device model
 * in this browser (PRD 9.15). A model that is missing has Download; one
 * that is here has no button, because a page can't remove Gemini Nano or
 * Chrome's speech pack and the browser manages that storage. The button's
 * place is kept in every state, so a download finishing moves nothing.
 */
export function ModelsSection({
  settings,
  onChange,
  models,
  offline = false,
  onDownload,
  onSetUp,
  canSetUpNano = false,
}: SectionProps & {
  models: readonly ModelState[];
  /** A download needs the network. */
  offline?: boolean;
  onDownload?: (model: ModelState) => void;
  /**
   * Go back to a setup step that was skipped (PRD 9.15). Buddy's voice and
   * the speech pack are asked for when their setting was turned off by the
   * Skip; Gemini Nano when the cloud reader is the person's own choice.
   */
  onSetUp?: (model: SetUpModel) => void;
  /** The cloud reader was chosen by skipping Gemini Nano's download. */
  canSetUpNano?: boolean;
}) {
  const unloads = settings.modelUnloading === "after-unused";
  const [asking, setAsking] = useState<SetUpModel | null>(null);
  // A skipped model is set up on its own step, after saying so; any other
  // missing model downloads here, as before.
  const press = (model: ModelState) => {
    const skipped =
      model.status === "missing" &&
      ((model.id === "voice" && !settings.speaksAloud) ||
        (model.id === "speech" && settings.voiceInput === "off"));
    if (skipped && onSetUp && model.id !== "nano") setAsking(model.id);
    else onDownload?.(model);
  };
  const notice = asking ? SET_UP[asking] : null;
  return (
    <SettingGroup icon={CpuIcon} id="models" title="Models and storage">
      <SettingRow label="Load the models" tip={SETTINGS_TIPS.loadModels} wide>
        <Segmented
          label="Load the models"
          onChange={(modelLoading) => onChange({ modelLoading })}
          options={[
            { id: "eager", label: "When the app opens" },
            { id: "on-start", label: "When a session starts" },
          ]}
          value={settings.modelLoading}
        />
      </SettingRow>
      <SettingRow label="Unload them" tip={SETTINGS_TIPS.unloadModels} wide>
        <Segmented
          label="Unload the models"
          onChange={(modelUnloading) => onChange({ modelUnloading })}
          options={[
            { id: "never", label: "Never" },
            { id: "after-unused", label: "When unused for" },
          ]}
          value={settings.modelUnloading}
        />
        <span className="set-minutes" data-off={!unloads || undefined}>
          <NumberField
            aria-label="Minutes unused before unloading"
            className="repeat__count"
            isDisabled={!unloads}
            maxValue={UNLOAD_AFTER_MINUTES_MAX}
            minValue={1}
            onChange={(minutes) => {
              if (Number.isFinite(minutes)) {
                onChange({ unloadAfterMinutes: Math.max(1, Math.round(minutes)) });
              }
            }}
            value={settings.unloadAfterMinutes}
          >
            <NumberField.Group>
              <NumberField.DecrementButton />
              <NumberField.Input />
              <NumberField.IncrementButton />
            </NumberField.Group>
          </NumberField>
          min
        </span>
      </SettingRow>
      {models.map((model) => (
        <SettingRow
          hint={
            <span data-tone={model.status === "failed" ? "danger" : undefined}>
              <span className="set-model__use">{model.use} · </span>
              {MODEL_STATUS[model.status]}
              {model.status === "downloading"
                ? ` · ${Math.round((model.fraction ?? 0) * 100)}%`
                : ""}
            </span>
          }
          key={model.id}
          label={
            <span className="set-model">
              <HugeiconsIcon
                aria-hidden="true"
                icon={MODEL_ICONS[model.id]}
                size={20}
                strokeWidth={1.8}
              />
              {model.name}
            </span>
          }
        >
          <ModelSlot model={model} offline={offline} onDownload={press} />
        </SettingRow>
      ))}
      {canSetUpNano && onSetUp ? (
        <SettingRow
          hint="Buddy reads your screen on this computer, and nothing on it is sent to the cloud"
          label={
            <span className="set-model">
              <HugeiconsIcon aria-hidden="true" icon={AiBrain01Icon} size={20} strokeWidth={1.8} />
              Gemini Nano
            </span>
          }
        >
          <span className="set-model__slot">
            <Button
              aria-label="Set up Gemini Nano"
              className="set-fixed"
              isDisabled={offline}
              onPress={() => setAsking("nano")}
              variant="secondary"
            >
              Set up
            </Button>
          </span>
        </SettingRow>
      ) : null}
      <NoticeDialog
        confirm={notice?.confirm ?? "Continue"}
        isOpen={asking !== null}
        onConfirm={() => {
          if (asking) onSetUp?.(asking);
        }}
        onOpenChange={(open) => {
          if (!open) setAsking(null);
        }}
        title={notice?.title ?? ""}
      >
        <p>{notice?.body}</p>
      </NoticeDialog>
    </SettingGroup>
  );
}

/**
 * The button's place is kept in every state (116 by 40), so a download
 * finishing, or a check landing, moves nothing.
 */
function ModelSlot({
  model,
  offline,
  onDownload,
}: {
  model: ModelState;
  offline: boolean;
  onDownload?: (model: ModelState) => void;
}) {
  const action = modelAction(model);
  return (
    <span className="set-model__slot">
      {model.status === "ready" ? (
        <HugeiconsIcon
          aria-hidden="true"
          className="set-model__ready"
          icon={Tick02Icon}
          size={20}
          strokeWidth={2.4}
        />
      ) : model.status === "downloading" || model.status === "checking" ? (
        <Button
          aria-label={`${model.status === "checking" ? "Checking" : "Downloading"} ${model.name}`}
          className="set-fixed"
          isDisabled
          variant="secondary"
        >
          <Spinner color="current" size="sm" />
        </Button>
      ) : action ? (
        <Button
          aria-label={action.name}
          className="set-fixed"
          isDisabled={offline && model.status !== "off"}
          onPress={() => onDownload?.(model)}
          variant="secondary"
        >
          {action.label}
        </Button>
      ) : null}
    </span>
  );
}

interface Leaves {
  icon: IconSvgElement;
  what: string;
  where: string;
  tone: "stays" | "sent" | "saved";
}

/**
 * The same facts on a device without Gemini Nano (PRD 8.2): the words on the
 * screen do leave, redacted, and nothing is said to Buddy to begin with.
 */
const LEAVES_CLOUD: readonly Leaves[] = [
  { icon: Image01Icon, what: "Screenshots", where: "Stay on this device", tone: "stays" },
  {
    icon: TextIcon,
    what: "The words on your screen",
    where: "Sent to Gemini with private details removed, never stored",
    tone: "sent",
  },
  {
    icon: CloudUploadIcon,
    what: "The text activity log",
    where: "Sent to the judge, never stored",
    tone: "sent",
  },
  {
    icon: SecurityCheckIcon,
    what: "Goal, verdict and summary",
    where: "Saved to your account",
    tone: "saved",
  },
];

/** How this device reads the screen, in one line each (PRD 9.15). */
const READERS: Record<"device" | "cloud", { name: string; hint: string }> = {
  device: { name: "Gemini Nano", hint: "Your screen is read on this device" },
  cloud: {
    name: "Text reader and Gemini",
    hint: "The words are read here, then checked in the cloud",
  },
};

/** What leaves the device (PRD 9.15), as four facts: what, and where it goes. */
const LEAVES: readonly Leaves[] = [
  { icon: Image01Icon, what: "Screenshots", where: "Stay on this device", tone: "stays" },
  {
    icon: CloudUploadIcon,
    what: "The text activity log",
    where: "Sent to the judge, never stored",
    tone: "sent",
  },
  {
    icon: Note01Icon,
    what: "Your plan and what got in the way",
    where: "Never stored",
    tone: "stays",
  },
  {
    icon: SecurityCheckIcon,
    what: "Goal, verdict and summary",
    where: "Saved to your account",
    tone: "saved",
  },
];

/**
 * Account and data (PRD 9.15). A guest sees Sign in with Google and
 * Delete my data, never a sign-out; a signed-in user sees who they are,
 * Sign out and Delete my account and data.
 */
export function AccountSection({
  account,
  deleteError,
  deleting: busy = false,
  signingIn = false,
  offline = false,
  reader = "device",
  onSignIn,
  onSignOut,
  onDelete,
}: {
  account: Account;
  /** Which reader this device uses: Gemini Nano, or the text reader and the cloud. */
  reader?: "device" | "cloud";
  deleteError?: string;
  /** The deletion is running. */
  deleting?: boolean;
  /** Google's window is open for a guest. */
  signingIn?: boolean;
  /** Deleting needs the server (PRD 9.18). */
  offline?: boolean;
  onSignIn?: () => void;
  onSignOut?: () => void;
  onDelete?: () => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const guest = account.kind === "guest";
  return (
    <SettingGroup icon={UserCircleIcon} id="account" title="Account and data">
      {guest ? (
        <SettingRow hint="Your records stay in this browser" label="Guest">
          <Button isPending={signingIn} onPress={onSignIn} variant="primary">
            <GoogleG />
            Sign in with Google
          </Button>
        </SettingRow>
      ) : (
        <SettingRow hint={account.email} label={account.name}>
          <Button onPress={onSignOut} variant="secondary">
            Sign out
          </Button>
        </SettingRow>
      )}
      <SettingRow
        hint={READERS[reader].hint}
        label="How Buddy reads your screen"
        tip={READER_TIPS[reader]}
      >
        <span className="set-value">{READERS[reader].name}</span>
      </SettingRow>
      <div className="set-row set-leaves">
        <span className="set-row__label">What leaves your device</span>
        <ul>
          {(reader === "cloud" ? LEAVES_CLOUD : LEAVES).map((item) => (
            <li data-tone={item.tone} key={item.what}>
              <HugeiconsIcon aria-hidden="true" icon={item.icon} size={20} strokeWidth={1.8} />
              <span>{item.what}</span>
              <b>{item.where}</b>
            </li>
          ))}
        </ul>
      </div>
      <SettingRow label={guest ? "Delete my data" : "Delete my account and data"}>
        <Button className="set-danger" onPress={() => setDeleting(true)} variant="ghost">
          Delete
        </Button>
      </SettingRow>
      <SettingRow hint="The licences of what Dakoro is built with" label="Credits">
        <Link className="link set-link" to="/credits">
          See credits
        </Link>
      </SettingRow>
      <ConfirmDialog
        busy={busy}
        confirm={guest ? "Delete my data" : "Delete account and data"}
        confirmDisabled={offline}
        error={offline ? "You're offline. Deleting waits until you're back online." : deleteError}
        isOpen={deleting}
        onConfirm={() => onDelete?.()}
        onOpenChange={setDeleting}
        title={guest ? "Delete your data?" : "Delete your account and data?"}
      >
        Sessions, activity, routines, awards and settings go for good. The downloaded models stay in
        this browser.
      </ConfirmDialog>
    </SettingGroup>
  );
}
