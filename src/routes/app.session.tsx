import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useAuth } from "../app/auth/AuthProvider";
import { buddyAvatarFromProfile } from "../app/buddy/avatar";
import { useAppGate } from "../app/gate/AppGate";
import { fakeSessionScenarioFromSearch } from "../app/session/fake-session";
import { SessionScreen } from "../app/session/SessionScreen";
import { consumeSessionHandoff, readSessionHandoff } from "../app/session-setup/handoff";

export const Route = createFileRoute("/app/session")({
  component: SessionRoute,
});

/**
 * The session screen (PRD 8.1, 9.4-9.7). Setup hands over the goal, place,
 * duration, mode and key names; the screen runs the session machine from
 * there. A routine join is the same hand-off with the routine's saved setup
 * and a title. In development, `?fakeSession=` swaps in the session fakes.
 */
function SessionRoute() {
  const gate = useAppGate();
  const auth = useAuth();
  const [handoff] = useState(readSessionHandoff);
  const [scenario] = useState(() =>
    import.meta.env.DEV ? fakeSessionScenarioFromSearch(window.location.search) : null,
  );
  // The screen has taken the setup. Back after a finished session, or a
  // reload, must not start the previous goal again.
  useEffect(consumeSessionHandoff, []);
  if (gate.step?.kind !== "dashboard") return null;
  return (
    <SessionScreen
      buddy={gate.buddy ? buddyAvatarFromProfile(gate.buddy.avatar) : undefined}
      guest={auth.state === "guest"}
      handoff={handoff}
      onSignIn={() => void auth.signInWithGoogle()}
      scenario={scenario}
    />
  );
}
