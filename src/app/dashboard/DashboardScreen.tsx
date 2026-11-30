import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { env } from "~/config/runtime";
import { useAuth } from "../auth/AuthProvider";
import { ERI_AVATAR } from "../auth/buddy-profile";
import {
  type AwardEngine,
  createDefaultAwardEngine,
  createFakeAwardEngine,
  SAMPLE_AWARDS,
} from "../awards/engine";
import { buddyAvatarFromProfile } from "../buddy/avatar";
import { useAppGate } from "../gate/AppGate";
import { useModelStatus } from "../model-status";
import {
  askForNotifications,
  askOnFirstDashboardVisit,
  type NotificationChoice,
  notificationChoice,
  notificationsSupported,
} from "../notifications";
import { useStartSession } from "../session-setup/useStartSession";
import { useOnline } from "../shell/useOnline";
import { Dashboard } from "./Dashboard";
import type { DashboardData } from "./types";
import { useDashboardData } from "./useDashboardData";

/** Today's date in the user's own zone, as the check-in graph expects it. */
function localToday(now: Date) {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

/** `?fakeAwards=one|many` for screenshots and the e2e (test builds only). */
function devAwards(): AwardEngine | null {
  if (!__E2E_FAKES__) return null;
  const value = new URLSearchParams(window.location.search).get("fakeAwards");
  if (value === null) return null;
  return createFakeAwardEngine({
    unseen: value === "many" ? SAMPLE_AWARDS : SAMPLE_AWARDS.slice(0, 1),
  });
}

/**
 * The dashboard (PRD 9.3): the composer, Again, upcoming routine
 * occurrences, check-ins and recent activity. The account's Buddy profile
 * sets the greeting and the avatar; every other number comes from the small
 * typed reads in `data.ts`, which answer with nothing until the session,
 * routine and activity stores exist.
 */
export function DashboardScreen({ awards }: { awards?: AwardEngine } = {}) {
  const { buddy } = useAppGate();
  const auth = useAuth();
  const online = useOnline();
  const model = useModelStatus();
  const navigate = useNavigate();
  const { start, busy } = useStartSession();
  const [engine] = useState(() => awards ?? devAwards() ?? createDefaultAwardEngine());
  const [now] = useState(() => new Date());
  const today = localToday(now);
  const { snapshot } = useDashboardData(auth.user?.uid ?? null, today, engine);
  const [notifications, setNotifications] = useState<NotificationChoice>(notificationChoice);
  const [asking, setAsking] = useState(false);

  // PRD 9.3: the first dashboard visit asks for notification permission
  // itself, once. Asking again is the browser's call; a dismissed prompt is
  // remembered so later visits only show the notice.
  useEffect(() => {
    if (!notificationsSupported() || Notification.permission !== "default") return;
    let live = true;
    void askOnFirstDashboardVisit().then((choice) => {
      if (live) setNotifications(choice);
    });
    return () => {
      live = false;
    };
  }, []);

  const data: DashboardData = {
    name: buddy?.userName ?? "Friend",
    buddyAvatar: buddy ? buddyAvatarFromProfile(buddy.avatar) : ERI_AVATAR,
    streak: snapshot.checkIns.streak,
    doneToday: snapshot.checkIns.doneToday,
    checkIns: snapshot.checkIns.checkIns,
    today,
    upcoming: snapshot.upcoming,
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

  return (
    <Dashboard
      asking={asking}
      busy={busy || model === "loading"}
      data={data}
      guest={auth.state === "guest"}
      hour={now.getHours()}
      offline={!online}
      onEnableNotifications={() => void enableNotifications()}
      onNewRoutine={() => void navigate({ to: "/app/routines", search: true })}
      onSeeActivity={() => void navigate({ to: "/app/activity", search: true })}
      onAwardsSeen={(list) => {
        void engine.markSeen(list.map((award) => award.id ?? award.title));
      }}
      onOpenAchievements={(list) =>
        void navigate({
          to: "/app/achievements",
          // Done is the moment the user has seen these; Achievements marks
          // them "New" from this link rather than from seenAt.
          search: { fresh: list.map((award) => award.id).join(",") },
        })
      }
      maxMinutes={env.VITE_MAX_SESSION_MINUTES}
      onStart={start}
    />
  );
}
