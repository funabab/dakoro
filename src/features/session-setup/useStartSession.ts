import { useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import type { SessionSetup } from "../dashboard/types";
import { appModelLoader } from "../shell/model-status";
import { rememberSessionSetup } from "./handoff";

/**
 * Starting a session from either setup form (PRD 9.4). The setup is kept for
 * the session screen, which reads it once and runs the session machine.
 *
 * `prepare()` is called when the user begins setting a session up: it loads
 * the models (or warms them again, since Chrome may have unloaded Gemini
 * Nano), whatever the loading setting says (PRD 9.10).
 *
 * Starting while the models are still loading is a loading state, never an
 * error: the press waits for the load to settle and then opens the session.
 * A model that could not be loaded doesn't block it either; the session
 * itself handles a model that isn't there (PRD 9.6).
 */
export function useStartSession() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const live = useRef(true);

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const prepare = useCallback(() => {
    void appModelLoader().ensure();
  }, []);

  const start = useCallback(
    (setup: SessionSetup) => {
      setBusy(true);
      void appModelLoader()
        .ensure()
        .then(() => {
          if (!live.current) return;
          setBusy(false);
          rememberSessionSetup(setup);
          void navigate({ to: "/app/session" });
        });
    },
    [navigate],
  );

  return { start, busy, prepare };
}
