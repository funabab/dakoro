import { Button } from "@heroui/react";
import { ArrowLeft02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useSyncExternalStore } from "react";
import { Eri } from "../app/Eri";
import {
  readSessionSetup,
  sessionSetupVersion,
  subscribeSessionSetup,
} from "../app/session-setup/handoff";
import { MODES, PLACES } from "../app/session-setup/setup";

export const Route = createFileRoute("/app/session")({
  component: SessionPlaceholder,
});

/**
 * Where a started session will open. The session view is built in the next
 * batch; until then this screen only shows what setup handed over (the goal,
 * where, how long and the mode), so nothing pretends to be a run.
 */
export function SessionPlaceholder() {
  // Starting again from the sidebar while this screen is already open does
  // not remount the route, so subscribe to the hand-off: every new setup
  // re-renders, and the summary below is read fresh.
  useSyncExternalStore(subscribeSessionSetup, sessionSetupVersion, () => 0);
  const setup = readSessionSetup();
  const navigate = useNavigate();

  useEffect(() => {
    document.getElementById("session-title")?.focus();
  }, []);

  return (
    <section aria-labelledby="session-title" className="page">
      <div className="session-soon">
        <Eri pose="cheer" size={104} />
        <h1 className="page__title" id="session-title" tabIndex={-1}>
          Sessions are coming next
        </h1>
        {setup ? (
          <>
            <p className="page-empty__text">This is what setup handed over:</p>
            <dl className="session-soon__summary">
              <div>
                <dt>Goal</dt>
                <dd>{setup.goal}</dd>
              </div>
              <div>
                <dt>Where</dt>
                <dd>{PLACES[setup.where].label}</dd>
              </div>
              <div>
                <dt>How long</dt>
                <dd>{setup.minutes} minutes</dd>
              </div>
              {setup.mode ? (
                <div>
                  <dt>Mode</dt>
                  <dd>{MODES[setup.mode].label}</dd>
                </div>
              ) : null}
              {setup.keyNames.length > 0 ? (
                <div>
                  <dt>Watching for</dt>
                  <dd>{setup.keyNames.join(", ")}</dd>
                </div>
              ) : null}
            </dl>
          </>
        ) : (
          <p className="page-empty__text">
            No setup yet. Start a session from the dashboard or the sidebar.
          </p>
        )}
        <Button onPress={() => void navigate({ to: "/app/dashboard", search: true })}>
          <HugeiconsIcon icon={ArrowLeft02Icon} size={18} strokeWidth={2.2} />
          Back to dashboard
        </Button>
      </div>
    </section>
  );
}
