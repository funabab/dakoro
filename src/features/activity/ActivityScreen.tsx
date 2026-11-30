import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { env } from "~/config/runtime";
import { buddyAvatarFromProfile } from "../../shared/buddy/avatar";
import { useAuth } from "../auth/AuthProvider";
import { ERI_AVATAR } from "../auth/buddy-profile";
import { SetupModal } from "../session-setup/SetupModal";
import { DEFAULT_SETUP } from "../session-setup/setup";
import { useStartSession } from "../session-setup/useStartSession";
import { useAppGate } from "../shell/AppGate";
import { ActivityPage } from "./ActivityPage";
import { useActivityData } from "./useActivityData";

/**
 * The Activity screen: the log wired to the progress API. The empty state's
 * Start session opens the same setup dialog as the shell, so starting from a
 * quiet log never bounces the user to another page first.
 */
export function ActivityScreen() {
  const auth = useAuth();
  const gate = useAppGate();
  const navigate = useNavigate();
  const { start, busy } = useStartSession();
  const [setupOpen, setSetupOpen] = useState(false);
  const data = useActivityData(auth.user?.uid ?? null);
  const buddyAvatar = gate.buddy ? buddyAvatarFromProfile(gate.buddy.avatar) : ERI_AVATAR;

  return (
    <>
      <ActivityPage
        buddyAvatar={buddyAvatar}
        items={data.items}
        loadingMore={data.loadingMore}
        loadMoreFailed={data.moreFailed}
        nextBefore={data.nextBefore !== null}
        onLoadEarlier={data.loadEarlier}
        onOpenAward={(award) => void navigate({ to: "/app/achievements", search: { award } })}
        onRetry={data.retry}
        onSeeCheckIns={() => void navigate({ to: "/app/dashboard" })}
        onStart={() => setSetupOpen(true)}
        sessions={data.sessions}
        status={data.status}
        summary={data.summary}
      />
      <SetupModal
        busy={busy}
        defaults={DEFAULT_SETUP}
        isOpen={setupOpen}
        maxMinutes={env.VITE_MAX_SESSION_MINUTES}
        onOpenChange={setSetupOpen}
        onStart={(setup) => {
          setSetupOpen(false);
          start(setup);
        }}
      />
    </>
  );
}
