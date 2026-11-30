import { useNavigate } from "@tanstack/react-router";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { env } from "~/config/runtime";
import { appClock } from "../../lib/clock";
import { useOnline } from "../../shared/hooks/useOnline";
import {
  askForNotifications,
  type NotificationChoice,
  notificationChoice,
  notificationsSupported,
} from "../../shared/notifications";
import { useAuth } from "../auth/AuthProvider";
import { DEFAULT_BUDDY_PROFILE } from "../auth/buddy-profile";
import { deleteMyAccount, describeDeleteError } from "../auth/delete-account";
import { useGuestSignIn } from "../auth/GuestSignIn";
import { reloadApp } from "../auth/reload";
import { TimeZoneChangeTooSoonError } from "../auth/user-record";
import { useAppGate } from "../shell/AppGate";
import { recheckAwards } from "../shell/app-open";
import { forgetAppearance } from "./appearance";
import { type SaveState, SettingsPage } from "./SettingsPage";
import { AccountSection, ModelsSection, NotificationsSection } from "./sections-system";
import {
  AppearanceSection,
  BuddySection,
  SessionDefaultsSection,
  TimeZoneSection,
} from "./sections-you";
import { type Settings, VOICE_SPEED_RATE } from "./settings";
import { timeZoneView } from "./time-zone";
import type { Account, NotificationStatus, SettingsSection } from "./types";
import { useDeviceModels } from "./useDeviceModels";
import { useVoicePicker } from "./useVoicePicker";

/** How long the "Saved" tick stays after a change. */
const SAVED_MS = 1800;

const NOTIFY: Record<NotificationChoice, NotificationStatus> = {
  granted: "on",
  off: "off",
  denied: "blocked",
};

export interface SettingsScreenProps {
  /** The section the address asks for. */
  section?: SettingsSection;
  onSectionChange?: (section: SettingsSection) => void;
  /** Test seams: the account deletion and the test notification. */
  deleteAccount?: () => Promise<void>;
  sendTestNotification?: (silent: boolean) => void;
}

function showTestNotification(silent: boolean) {
  try {
    new Notification("Dakoro", {
      body: "This is how Buddy reaches you outside the tab.",
      tag: "dakoro-test",
      silent,
    });
  } catch (error) {
    console.warn("Dakoro couldn't send the test notification.", error);
  }
}

/**
 * /app/settings (PRD 9.15): the approved layout A, one section at a time,
 * over the account's real settings. Every change saves as it is made, to
 * `users/{uid}` through the gate, so it follows the user to their other
 * devices and applies from the next session. A failed save puts the old
 * value back and says so, with a retry.
 */
export function SettingsScreen({
  section,
  onSectionChange,
  deleteAccount = deleteMyAccount,
  sendTestNotification = showTestNotification,
}: SettingsScreenProps) {
  const gate = useAppGate();
  const auth = useAuth();
  const online = useOnline();
  const navigate = useNavigate();
  const signIn = useGuestSignIn();
  const { settings, saveSettings } = gate;

  // ---------- saving ----------
  const [save, setSave] = useState<SaveState>("idle");
  const failed = useRef<(() => Promise<void>) | null>(null);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const track = useCallback((write: () => Promise<void>) => {
    if (savedTimer.current) clearTimeout(savedTimer.current);
    write().then(
      () => {
        failed.current = null;
        setSave("saved");
        savedTimer.current = setTimeout(() => setSave("idle"), SAVED_MS);
      },
      (error: unknown) => {
        console.error("Dakoro couldn't save the setting.", error);
        failed.current = write;
        setSave("failed");
      },
    );
  }, []);

  useEffect(
    () => () => {
      if (savedTimer.current) clearTimeout(savedTimer.current);
    },
    [],
  );

  const change = useCallback(
    (next: Partial<Settings>) => track(() => saveSettings(next)),
    [track, saveSettings],
  );

  // ---------- time zone ----------
  const [now, setNow] = useState(() => appClock.now());
  const [zoneError, setZoneError] = useState<string>();
  const [zoneBusy, setZoneBusy] = useState(false);
  useEffect(() => {
    void appClock.sync().then(() => setNow(appClock.now()));
  }, []);
  const zone = timeZoneView({
    zone: gate.zone.zone,
    history: gate.zone.history,
    changedAt: gate.zone.changedAt,
    now,
    intervalDays: env.VITE_TIME_ZONE_CHANGE_DAYS,
  });

  async function changeZone(next: string): Promise<boolean> {
    setZoneBusy(true);
    setZoneError(undefined);
    try {
      await gate.changeTimeZone(next);
      setNow(appClock.now());
      setSave("saved");
      return true;
    } catch (error) {
      console.error("Dakoro couldn't change the time zone.", error);
      setZoneError(
        error instanceof TimeZoneChangeTooSoonError
          ? "It was changed too recently to change it again."
          : "Couldn't change it. Check your connection and try again.",
      );
      return false;
    } finally {
      setZoneBusy(false);
    }
  }

  // ---------- you and Buddy ----------
  const profile = gate.buddy ?? DEFAULT_BUDDY_PROFILE;
  const voice = useVoicePicker(VOICE_SPEED_RATE[settings.voiceSpeed]);
  const saveBuddy = gate.saveBuddy;
  // The name and the avatar save separately and a save can still be on its
  // way when the next change comes. Each change is laid over the newest
  // profile chosen here, not the last one saved, and the writes go one after
  // another, so a slow name save can never put the old avatar back.
  const chosenProfile = useRef(profile);
  const profileSaves = useRef<Promise<void>>(Promise.resolve());
  const profileSaving = useRef(0);
  // With nothing on its way, the account's profile is the newest there is.
  if (profileSaving.current === 0) chosenProfile.current = profile;
  const changeProfile = useCallback(
    (change: Partial<typeof profile>) => {
      const next = { ...chosenProfile.current, ...change };
      chosenProfile.current = next;
      profileSaving.current += 1;
      const save = profileSaves.current
        .catch(() => {})
        .then(() => saveBuddy(next))
        .finally(() => {
          profileSaving.current -= 1;
        });
      profileSaves.current = save;
      return track(async () => {
        await save;
        // A name or avatar of one's own is Meet Buddy (PRD B.2).
        void recheckAwards();
      });
    },
    [track, saveBuddy],
  );

  // ---------- notifications ----------
  const [permission, setPermission] = useState<NotificationChoice>(notificationChoice);
  const [asking, setAsking] = useState(false);
  const notify: NotificationStatus = notificationsSupported() ? NOTIFY[permission] : "unsupported";

  async function turnOnNotifications() {
    setAsking(true);
    setPermission(await askForNotifications());
    setAsking(false);
  }

  // ---------- models ----------
  const { models, download } = useDeviceModels({
    actions: gate.device,
    voiceInput: settings.voiceInput,
    onVoiceInput: (voiceInput) => change({ voiceInput }),
    onChanged: gate.recheck,
  });

  // ---------- account ----------
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string>();
  const guest = auth.state === "guest";
  const account: Account = useMemo(() => {
    if (auth.state !== "google") return { kind: "guest" };
    const email = auth.user?.email ?? "";
    return { kind: "google", name: auth.user?.displayName?.trim() || email || "Friend", email };
  }, [auth.state, auth.user]);

  async function removeAccount() {
    setDeleting(true);
    setDeleteError(undefined);
    try {
      await deleteAccount();
      forgetAppearance();
      // A full reload drops everything this page still holds in memory and
      // lands on the sign-in screen (PRD 9.15).
      reloadApp();
    } catch (error) {
      console.error("Dakoro couldn't delete the account.", error);
      setDeleteError(describeDeleteError(error, guest));
      setDeleting(false);
    }
  }

  function signOut() {
    void auth
      .signOutAccount()
      .then(forgetAppearance)
      .catch((error: unknown) => {
        console.error("Dakoro couldn't sign out.", error);
      });
  }

  const props = { settings, onChange: change };
  const sections: Record<SettingsSection, ReactNode> = {
    appearance: <AppearanceSection {...props} />,
    "time-zone": (
      <TimeZoneSection
        busy={zoneBusy}
        error={zoneError}
        intervalDays={env.VITE_TIME_ZONE_CHANGE_DAYS}
        offline={!online}
        onChange={changeZone}
        view={zone}
      />
    ),
    buddy: (
      <BuddySection
        {...props}
        onPreview={voice.preview}
        onProfileChange={changeProfile}
        onVoicesWanted={voice.want}
        playing={voice.playing}
        profile={profile}
        voices={voice.list}
      />
    ),
    sessions: <SessionDefaultsSection {...props} maxMinutes={env.VITE_MAX_SESSION_MINUTES} />,
    notifications: (
      <NotificationsSection
        {...props}
        asking={asking}
        onTest={() => sendTestNotification(!settings.notificationSound)}
        onTurnOn={() => void turnOnNotifications()}
        status={notify}
      />
    ),
    models: <ModelsSection {...props} models={models} offline={!online} onDownload={download} />,
    account: (
      <>
        <AccountSection
          account={account}
          deleteError={deleteError}
          deleting={deleting}
          offline={!online}
          onDelete={() => void removeAccount()}
          onSignIn={signIn.start}
          onSignOut={signOut}
          signingIn={signIn.pending}
        />
        {signIn.dialog}
      </>
    ),
  };

  return (
    <SettingsPage
      initial={section}
      onRetry={() => {
        const retry = failed.current;
        if (retry) track(retry);
      }}
      onSectionChange={(next) => {
        onSectionChange?.(next);
        if (!onSectionChange) void navigate({ to: "/app/settings", search: { section: next } });
      }}
      save={save}
      sections={sections}
    />
  );
}
