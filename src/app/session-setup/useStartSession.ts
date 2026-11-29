import { useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import type { SessionSetup } from "../dashboard/types";
import { useModelStatus } from "../model-status";
import { rememberSessionSetup } from "./handoff";

/**
 * Starting a session from either setup form (PRD 9.4). The session screen
 * itself is built in the next batch, so this remembers the setup and opens
 * the placeholder that shows exactly what setup handed over.
 *
 * Starting while the models are still loading is a loading state, never an
 * error (PRD 9.10): the press waits for `ready` and then opens the same place.
 */
export function useStartSession() {
  const navigate = useNavigate();
  const model = useModelStatus();
  const [waiting, setWaiting] = useState<SessionSetup | null>(null);

  const open = useCallback(
    (setup: SessionSetup) => {
      rememberSessionSetup(setup);
      void navigate({ to: "/app/session", search: true });
    },
    [navigate],
  );

  useEffect(() => {
    if (!waiting || model !== "ready") return;
    setWaiting(null);
    open(waiting);
  }, [waiting, model, open]);

  const start = useCallback(
    (setup: SessionSetup) => {
      if (model !== "ready") {
        setWaiting(setup);
        return;
      }
      open(setup);
    },
    [model, open],
  );

  return { start, busy: waiting !== null };
}
