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
  Tick02Icon,
  UserCircleIcon,
  VolumeHighIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { useEffect, useState } from "react";
import { GoogleG } from "../auth/GoogleG";
import { ConfirmDialog } from "../shell/ConfirmDialog";
import { TIPS } from "../shell/tips";
import { Segmented, SettingGroup, SettingRow, Toggle } from "./parts";
import type { SectionProps } from "./sections-you";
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
};

/** Notifications are optional (owner): a status, a test and the sound. */
export function NotificationsSection({
  settings,
  onChange,
  status,
  onTurnOn,
  onTest,
}: SectionProps & {
  status: NotificationStatus;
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
      <SettingRow hint={state.hint} label="Notifications" tip={TIPS.notifications} wide>
        <Chip className="set-status" color={state.color} size="sm" variant="soft">
          {state.chip}
        </Chip>
        {status === "off" ? (
          <Button className="set-fixed" onPress={onTurnOn} variant="secondary">
            Turn on
          </Button>
        ) : (
          <Button
            aria-label="Send a test notification"
            className="set-fixed"
            isDisabled={status === "blocked"}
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
  ready: "On this computer",
  missing: "Not downloaded",
  downloading: "Downloading",
  failed: "Download failed",
};

/**
 * When the models load and unload, and each on-device model in this
 * browser with Download or Remove (PRD 9.15). The button keeps one width
 * and one place through every state, so a download finishing moves nothing.
 */
export function ModelsSection({
  settings,
  onChange,
  models,
  confirmRemove,
  onDownload,
  onRemove,
}: SectionProps & {
  models: readonly ModelState[];
  /** Open the Remove confirmation for this model at once (previews). */
  confirmRemove?: ModelState["id"];
  onDownload?: (model: ModelState) => void;
  onRemove?: (model: ModelState) => void;
}) {
  const [removing, setRemoving] = useState<ModelState | undefined>(
    models.find((model) => model.id === confirmRemove),
  );
  const unloads = settings.modelUnloading === "after-unused";
  return (
    <SettingGroup icon={CpuIcon} id="models" title="Models and storage">
      <SettingRow label="Load the models" tip={TIPS.loadModels} wide>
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
      <SettingRow label="Unload them" tip={TIPS.unloadModels} wide>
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
            maxValue={240}
            minValue={1}
            onChange={(unloadAfter) => {
              if (Number.isFinite(unloadAfter)) onChange({ unloadAfter });
            }}
            value={settings.unloadAfter}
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
          {model.status === "ready" ? (
            <Button
              aria-label={`Remove ${model.name}`}
              className="set-fixed"
              onPress={() => setRemoving(model)}
              variant="ghost"
            >
              Remove
            </Button>
          ) : model.status === "downloading" ? (
            <Button
              aria-label={`Downloading ${model.name}`}
              className="set-fixed"
              isDisabled
              variant="secondary"
            >
              <Spinner color="current" size="sm" />
            </Button>
          ) : (
            <Button
              aria-label={`${model.status === "failed" ? "Try downloading" : "Download"} ${model.name}`}
              className="set-fixed"
              onPress={() => onDownload?.(model)}
              variant="secondary"
            >
              {model.status === "failed" ? "Try again" : "Download"}
            </Button>
          )}
        </SettingRow>
      ))}
      <ConfirmDialog
        confirm="Remove"
        isOpen={Boolean(removing)}
        onConfirm={() => {
          if (removing) onRemove?.(removing);
          setRemoving(undefined);
        }}
        onOpenChange={(open) => {
          if (!open) setRemoving(undefined);
        }}
        title={`Remove ${removing?.name ?? "this model"}?`}
      >
        {removing?.id === "nano"
          ? "Sessions on this device need it. You can download it again."
          : "You can download it again."}
      </ConfirmDialog>
    </SettingGroup>
  );
}

/** What leaves the device (PRD 9.15), as four facts: what, and where it goes. */
const LEAVES: readonly {
  icon: IconSvgElement;
  what: string;
  where: string;
  tone: "stays" | "sent" | "saved";
}[] = [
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
  confirmDelete = false,
  deleteError,
  onSignIn,
  onSignOut,
  onDelete,
}: {
  account: Account;
  /** Open the delete confirmation at once (previews). */
  confirmDelete?: boolean;
  deleteError?: string;
  onSignIn?: () => void;
  onSignOut?: () => void;
  onDelete?: () => void;
}) {
  const [deleting, setDeleting] = useState(confirmDelete);
  const guest = account.kind === "guest";
  return (
    <SettingGroup icon={UserCircleIcon} id="account" title="Account and data">
      {guest ? (
        <SettingRow hint="Your records stay in this browser" label="Guest">
          <Button onPress={onSignIn} variant="primary">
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
      <div className="set-row set-leaves">
        <span className="set-row__label">What leaves your device</span>
        <ul>
          {LEAVES.map((item) => (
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
      <ConfirmDialog
        confirm={guest ? "Delete my data" : "Delete account and data"}
        error={deleteError}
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
