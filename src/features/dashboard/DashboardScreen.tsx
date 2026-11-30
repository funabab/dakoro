import { useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { env } from "~/config/runtime";
import { hourOfDay } from "~/lib/progress";
import { appClock } from "../../lib/clock";
import { buddyAvatarFromProfile } from "../../shared/buddy/avatar";
import { useOnline } from "../../shared/hooks/useOnline";
import {
  askForNotifications,
  askOnFirstDashboardVisit,
  type NotificationChoice,
  notificationChoice,
  notificationsSupported,
  watchNotificationChoice,
} from "../../shared/notifications";
import { useAuth } from "../auth/AuthProvider";
import { ERI_AVATAR } from "../auth/buddy-profile";
import { type AwardEngine, createDefaultAwardEngine } from "../awards/engine";
import { createAppRoutineApi } from "../routines/data";
import { occurrenceSetup } from "../routines/rows";
import { endRunningSession, useActiveSession } from "../session/useActiveSession";
import { rememberRoutineSession } from "../session-setup/handoff";
import { useStartSession } from "../session-setup/useStartSession";
import { useAppGate } from "../shell/AppGate";
import { ensureAppOpen } from "../shell/app-open";
import { useModelStatus } from "../shell/model-status";
import { Dashboard } from "./Dashboard";
import { occurrenceRow, UPCOMING_WEEKS } from "./data";
import type { DashboardData, Occurrence } from "./types";
import { useDashboardData } from "./useDashboardData";

/** How often a page left open re-derives "Now" and the minutes left. */
const DUE_TICK_MS = 15_000;

/**
 * The dashboard (PRD 9.3): the composer, Again, upcoming routine
 * occurrences, check-ins and recent activity. The account's Buddy profile
 * sets the greeting and the avatar; every other number comes from the typed
 * reads in `data.ts`, over the routines and progress engines.
 */
export function DashboardScreen({ awards }: { awards?: AwardEngine } = {}) {
  const gate = useAppGate();
  const { buddy, timeZone } = gate;
  const auth = useAuth();
  const online = useOnline();
  const model = useModelStatus();
  const navigate = useNavigate();
  const { start, busy, prepare } = useStartSession();
  const uid = auth.user?.uid ?? null;
  const [engine] = useState(() => awards ?? createDefaultAwardEngine());
  // PRD 9.4: a session running in another tab or on another device means
  // this one can't start one, and says so before any setup is done.
  const running = useActiveSession(uid);
  const { status, snapshot, reload } = useDashboardData({ uid, timeZone, awards: engine });
  const [now, setNow] = useState(() => appClock.now());
  const [notifications, setNotifications] = useState<NotificationChoice>(notificationChoice);
  const [asking, setAsking] = useState(false);
  const [skipping, setSkipping] = useState<string>();
  const [routineError, setRoutineError] = useState<string | null>(null);
  const routines = useMemo(
    () => (uid ? createAppRoutineApi(uid, timeZone) : null),
    [uid, timeZone],
  );

  // PRD 9.3: the first dashboard visit asks for notification permission
  // itself, once per account. Asking again is the browser's call; a
  // dismissed prompt is remembered so later visits only show the notice.
  const asked = gate.settings.notificationsAsked;
  const saveSettings = gate.saveSettings;
  useEffect(() => {
    if (!notificationsSupported() || Notification.permission !== "default") return;
    let live = true;
    void askOnFirstDashboardVisit({
      asked,
      remember: () => saveSettings({ notificationsAsked: true }),
    }).then((choice) => {
      if (live) setNotifications(choice);
    });
    return () => {
      live = false;
    };
  }, [asked, saveSettings]);

  // The browser's own answer, whenever it lands: the notice goes as soon as
  // notifications are allowed, with no reload.
  useEffect(() => watchNotificationChoice(setNotifications), []);

  // "Now" and the minutes left are worked out from the trusted clock while
  // the page stays open, and a join window that closes reads the list again.
  const upcoming = useMemo(
    () =>
      snapshot.upcoming
        .map((item) => (item.source ? occurrenceRow(item.source, now, timeZone) : item))
        .filter((item) => !item.source || now < item.source.joinUntil),
    [snapshot.upcoming, now, timeZone],
  );
  const closed = snapshot.upcoming.length - upcoming.length;
  useEffect(() => {
    const timer = setInterval(() => setNow(appClock.now()), DUE_TICK_MS);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (closed > 0) reload();
  }, [closed, reload]);

  const data: DashboardData = {
    name: buddy?.userName ?? "Friend",
    buddyAvatar: buddy ? buddyAvatarFromProfile(buddy.avatar) : ERI_AVATAR,
    streak: snapshot.checkIns.streak,
    doneToday: snapshot.checkIns.doneToday,
    checkIns: snapshot.checkIns.checkIns,
    today: snapshot.today,
    upcoming,
    activity: snapshot.activity,
    recent: snapshot.recent,
    // A browser without the Notifications API gets no notice: there is
    // nothing it could turn on (PRD 9.3).
    notifications: notificationsSupported() ? notifications : "granted",
    awards: snapshot.awards,
  };

  async function enableNotifications() {
    setAsking(true);
    setNotifications(await askForNotifications());
    setAsking(false);
  }

  function join(occurrence: Occurrence) {
    const source = occurrence.source;
    if (!source || !routines) return;
    if (!routines.canJoin(source, appClock.now())) {
      setRoutineError("That session's join window has closed.");
      reload();
      return;
    }
    rememberRoutineSession({
      occurrenceId: source.id,
      name: source.name,
      setup: occurrenceSetup(source),
    });
    void navigate({ to: "/app/session" });
  }

  async function skip(occurrence: Occurrence) {
    const source = occurrence.source;
    if (!source || !routines) return;
    setSkipping(occurrence.id);
    setRoutineError(null);
    try {
      await appClock.sync();
      await routines.skip(source);
    } catch (error) {
      console.warn("Dakoro couldn't skip the occurrence.", error);
      setRoutineError(`Couldn't skip ${occurrence.name}. It may have already started.`);
    } finally {
      setSkipping(undefined);
      reload();
    }
  }

  return (
    <Dashboard
      asking={asking}
      busy={busy || model === "loading"}
      data={data}
      defaults={{
        where: "device",
        minutes: gate.settings.defaultMinutes,
        mode: gate.settings.defaultMode,
      }}
      guest={auth.state === "guest" ? gate.guestReminder : undefined}
      hour={hourOfDay(now, timeZone)}
      maxMinutes={env.VITE_MAX_SESSION_MINUTES}
      offline={!online}
      onAwardsSeen={(list) => {
        void engine.markSeen(list.map((award) => award.id ?? award.title));
      }}
      onEnableNotifications={() => void enableNotifications()}
      onJoin={join}
      onNewRoutine={() => void navigate({ to: "/app/routines" })}
      onOpenAchievements={(list) =>
        void navigate({
          to: "/app/achievements",
          // Done is the moment the user has seen these; Achievements marks
          // them "New" from this link rather than from seenAt.
          search: { fresh: list.map((award) => award.id).join(",") },
        })
      }
      onRetry={reload}
      onSeeActivity={() => void navigate({ to: "/app/activity" })}
      onSetupOpen={prepare}
      onSkip={(occurrence) => void skip(occurrence)}
      onStart={start}
      onEndRunning={
        uid
          ? async () => {
              await endRunningSession();
              // Record the ended session in the activity and read the
              // dashboard again, as an app open does for a stale one.
              void ensureAppOpen(uid, timeZone, { again: true }).then(reload);
            }
          : undefined
      }
      routineError={routineError}
      running={running}
      skipping={skipping}
      status={status}
      upcomingWeeks={UPCOMING_WEEKS}
    />
  );
}
