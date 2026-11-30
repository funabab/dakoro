import { useNavigate } from "@tanstack/react-router";
import { useMemo } from "react";
import { env } from "~/config/runtime";
import { useOnline } from "../../shared/hooks/useOnline";
import { rememberRoutineSession } from "../session-setup/handoff";
import { useAppGate } from "../shell/AppGate";
import { recheckAwards } from "../shell/app-open";
import { createAppRoutineApi, routinesClock } from "./data";
import { RoutinesView } from "./RoutinesView";

/**
 * /app/routines (PRD 9.11): the account's routines over the merged engine.
 * The gate has already read the account's recorded zone and the current
 * user; this screen builds the Firestore-backed API once per account and
 * hands a joined occurrence to the session (PRD 9.4).
 */
export function RoutinesScreen() {
  const gate = useAppGate();
  const online = useOnline();
  const navigate = useNavigate();
  const uid = gate.auth.user?.uid ?? null;
  const timeZone = gate.timeZone;
  const api = useMemo(() => (uid ? createAppRoutineApi(uid, timeZone) : null), [uid, timeZone]);

  if (!api) return null;

  return (
    <RoutinesView
      api={api}
      joinWindowMinutes={env.VITE_JOIN_WINDOW_MINUTES}
      maxMinutes={env.VITE_MAX_SESSION_MINUTES}
      now={routinesClock.now}
      offline={!online}
      sessionDefaults={{
        minutes: Math.min(gate.settings.defaultMinutes, env.VITE_MAX_SESSION_MINUTES),
        mode: gate.settings.defaultMode,
      }}
      // Creating a routine can earn an award outside a session; the
      // dashboard celebrates it on the next visit (PRD 9.3).
      onRoutinesChanged={() => void recheckAwards()}
      onJoined={(handoff) => {
        rememberRoutineSession(handoff);
        void navigate({ to: "/app/session" });
      }}
      syncClock={routinesClock.sync}
      timeZone={timeZone}
    />
  );
}
