import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useAuth } from "../features/auth/AuthProvider";
import { SessionScreen } from "../features/session/SessionScreen";
import { consumeSessionHandoff, readSessionHandoff } from "../features/session-setup/handoff";
import { useAppGate } from "../features/shell/AppGate";
import { buddyAvatarFromProfile } from "../shared/buddy/avatar";

export const Route = createFileRoute("/app/session")({
  component: SessionRoute,
});

/**
 * The session screen (PRD 8.1, 9.4-9.7). Setup hands over the goal, place,
 * duration, mode and key names; the screen runs the session machine from
 * there. A routine join is the same hand-off with the routine's saved setup
 * and a title. The account's settings are handed over as they are now and
 * stay fixed for the session (PRD 9.4).
 */
function SessionRoute() {
  const gate = useAppGate();
  const auth = useAuth();
  const [handoff] = useState(readSessionHandoff);
  // The screen has taken the setup. Back after a finished session, or a
  // reload, must not start the previous goal again.
  useEffect(consumeSessionHandoff, []);
  if (gate.step?.kind !== "dashboard") return null;
  return (
    <SessionScreen
      buddy={gate.buddy ? buddyAvatarFromProfile(gate.buddy.avatar) : undefined}
      guest={auth.state === "guest"}
      account={gate.settings}
      handoff={handoff}
    />
  );
}
