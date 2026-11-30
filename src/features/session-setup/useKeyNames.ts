import { useEffect, useMemo, useState } from "react";
import { readerRoute } from "~/lib/models/route";
import { appCloudKeyNames, appNano } from "~/lib/models/shared";
import {
  createKeyNamesAdapter,
  KEY_NAMES_DEBOUNCE_MS,
  NANO_READY,
  type NanoClient,
} from "~/lib/session";
import { prepareKeyNames } from "./setup";

/** What the key-names adapter needs from Nano. */
export type KeyNamesNano = Pick<NanoClient, "availability" | "generate"> & {
  /** The cloud model on a device without Nano: its last call hit the limit. */
  limited?: () => boolean;
};

/** Said beside the line when the cloud's limit kept the names from coming (PRD 9.4). */
export const KEY_NAMES_LIMIT_LINE =
  "Buddy's AI is at its free limit for now, so these are a quick guess. You can still start.";

/**
 * The key names for the "Watching for" line (PRD 9.4): Gemini Nano prepares
 * them a moment after typing stops, through the merged key-names adapter, so
 * a newer goal cancels the older work. The word-split stand-in is used only
 * where Nano cannot run; on a device with Nano, waiting for the real names is
 * better than showing guessed ones. Nano is checked lazily, when there is a
 * goal to watch for, so the dashboard doesn't set up the model on arrival.
 * The default is the app's one Nano client (`appNano`), the same one the
 * model loader and the session use, so Firebase AI is set up once per page.
 */
/**
 * On a device without Gemini Nano the names come from the cloud, from the
 * goal alone, and each one is a cloud call: wait for a longer pause.
 */
const CLOUD_KEY_NAMES_DEBOUNCE_MS = 1500;

function defaultModel(): KeyNamesNano {
  return readerRoute() === "cloud" ? appCloudKeyNames() : appNano();
}

export function useKeyNames(goal: string, nano: KeyNamesNano = defaultModel()) {
  const wants = goal.trim().length > 2;
  const [nanoState, setNanoState] = useState<"idle" | "checking" | "ready" | "unavailable">("idle");
  const [answer, setAnswer] = useState<{
    goal: string;
    names: string[];
    limited: boolean;
  } | null>(null);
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
    const timer = setTimeout(
      () => {
        void adapter.prepareNow(goal).then((names) => {
          // No names and a refused call: the cloud's limit, not a dull goal.
          const limited = names.length === 0 && (nano.limited?.() ?? false);
          if (live) setAnswer({ goal, names, limited });
        });
      },
      readerRoute() === "cloud" ? CLOUD_KEY_NAMES_DEBOUNCE_MS : KEY_NAMES_DEBOUNCE_MS,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [goal, wants, nanoState, adapter, nano]);

  const waiting = nanoState === "idle" || nanoState === "checking";
  return {
    names:
      edited && edited.length > 0
        ? edited
        : nanoState === "unavailable"
          ? prepareKeyNames(goal)
          : answer?.goal === goal
            ? // At the limit, the word-split stand-in is better than nothing.
              answer.limited
              ? prepareKeyNames(goal)
              : answer.names
            : [],
    /** The cloud model's limit kept the real names from coming. */
    limited: answer?.goal === goal && answer.limited,
    preparing: waiting || (nanoState === "ready" && answer?.goal !== goal),
    setNames: setEdited,
  };
}
