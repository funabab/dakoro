import { useEffect, useMemo, useState } from "react";
import {
  createKeyNamesAdapter,
  createNanoClient,
  KEY_NAMES_DEBOUNCE_MS,
  NANO_READY,
  type NanoClient,
} from "~/lib/session";
import { prepareKeyNames } from "./setup";

/** What the key-names adapter needs from Nano. */
export type KeyNamesNano = Pick<NanoClient, "availability" | "generate">;

// One client per page: the composer and the modal can both mount this hook,
// and Firebase AI should be set up once.
let shared: NanoClient | null = null;
function sharedNano() {
  shared ??= createNanoClient();
  return shared;
}

/**
 * The key names for the "Watching for" line (PRD 9.4): Gemini Nano prepares
 * them a moment after typing stops, through the merged key-names adapter, so
 * a newer goal cancels the older work. The word-split stand-in is used only
 * where Nano cannot run; on a device with Nano, waiting for the real names is
 * better than showing guessed ones. Nano is checked lazily, when there is a
 * goal to watch for, so the dashboard doesn't set up the model on arrival.
 */
export function useKeyNames(goal: string, nano: KeyNamesNano = sharedNano()) {
  const wants = goal.trim().length > 2;
  const [nanoState, setNanoState] = useState<"idle" | "checking" | "ready" | "unavailable">("idle");
  const [answer, setAnswer] = useState<{ goal: string; names: string[] } | null>(null);
  const [edited, setEdited] = useState<string[] | null>(null);
  const adapter = useMemo(() => createKeyNamesAdapter({ nano }), [nano]);

  useEffect(() => {
    if (!wants || nanoState !== "idle") return;
    setNanoState("checking");
    void nano.availability().then(
      (availability) => setNanoState(availability === NANO_READY ? "ready" : "unavailable"),
      // No backend (no Nano, no network): the stand-in is what's left.
      () => setNanoState("unavailable"),
    );
  }, [wants, nanoState, nano]);

  useEffect(() => () => adapter.dispose(), [adapter]);

  useEffect(() => {
    if (!wants || nanoState !== "ready") return;
    let live = true;
    const timer = setTimeout(() => {
      void adapter.prepareNow(goal).then((names) => {
        if (live) setAnswer({ goal, names });
      });
    }, KEY_NAMES_DEBOUNCE_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [goal, wants, nanoState, adapter]);

  const waiting = nanoState === "idle" || nanoState === "checking";
  return {
    names:
      edited && edited.length > 0
        ? edited
        : nanoState === "unavailable"
          ? prepareKeyNames(goal)
          : answer?.goal === goal
            ? answer.names
            : [],
    preparing: waiting || (nanoState === "ready" && answer?.goal !== goal),
    setNames: setEdited,
  };
}
