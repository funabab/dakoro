import { useCallback, useEffect, useRef, useState } from "react";
import { createPromptApiAdapter } from "~/lib/device/prompt-api";
import { speechCheck } from "~/lib/device/speech";
import { isVoiceModelReady } from "~/lib/device/voice";
import { setVoiceInputOff } from "~/lib/device/voice-input";
import type { OnboardingDeviceActions } from "../onboarding/steps";
import type { ModelState } from "./types";

type ModelId = ModelState["id"];
type Probe = "ready" | "missing" | "unsupported";

/** How Settings asks this browser about each model. */
export interface ModelProbes {
  nano(): Promise<Probe>;
  voice(): Promise<Probe>;
  speech(): Promise<Probe>;
}

const realProbes: ModelProbes = {
  async nano() {
    const check = await createPromptApiAdapter().check();
    if (check.status.kind !== "ok") return "unsupported";
    return check.needsDownload ? "missing" : "ready";
  },
  async voice() {
    return (await isVoiceModelReady()) ? "ready" : "missing";
  },
  async speech() {
    return (await speechCheck()).status;
  },
};

const MODELS: readonly Pick<ModelState, "id" | "name" | "use">[] = [
  { id: "nano", name: "Gemini Nano", use: "Buddy's thinking" },
  { id: "voice", name: "Phonon", use: "Buddy's voice" },
  { id: "speech", name: "Chrome's speech pack", use: "Your voice" },
];

type Statuses = Record<ModelId, Pick<ModelState, "status" | "fraction">>;

const CHECKING: Statuses = {
  nano: { status: "checking" },
  voice: { status: "checking" },
  speech: { status: "checking" },
};

/**
 * The status of each on-device model in this browser, and its download (PRD
 * 9.15). There is no remove: a page can't remove Gemini Nano or Chrome's
 * speech pack, so the browser manages that storage for all three (owner,
 * 2026-11-29).
 *
 * The downloads are onboarding's own actions, called straight from the
 * click, so Chrome's user activation is still live (TECH-STACK 7.2). The
 * speech pack is also where voice input comes back after a Skip: with the
 * pack here but voice input turned off, the row offers Turn on.
 */
export function useDeviceModels({
  actions,
  voiceInput,
  onVoiceInput,
  onChanged,
  probes = realProbes,
}: {
  actions: OnboardingDeviceActions;
  /** The account's voice input choice (PRD 9.15). */
  voiceInput: "on" | "off";
  onVoiceInput: (choice: "on" | "off") => void;
  /** A model arrived: the gate's own checks should be read again. */
  onChanged?: () => void;
  probes?: ModelProbes;
}) {
  const [statuses, setStatuses] = useState<Statuses>(CHECKING);
  const live = useRef(true);
  const downloads = useRef(new Map<ModelId, AbortController>());

  const set = useCallback((id: ModelId, next: Pick<ModelState, "status" | "fraction">) => {
    if (live.current) setStatuses((current) => ({ ...current, [id]: next }));
  }, []);

  useEffect(() => {
    live.current = true;
    const running = downloads.current;
    for (const id of ["nano", "voice", "speech"] as const) {
      probes[id]().then(
        (status) => set(id, { status }),
        () => set(id, { status: "missing" }),
      );
    }
    return () => {
      live.current = false;
      for (const controller of running.values()) controller.abort();
      running.clear();
    };
  }, [probes, set]);

  const download = useCallback(
    (model: Pick<ModelState, "id">) => {
      const id = model.id;
      if (downloads.current.has(id)) return;
      // The speech pack is already here and only voice input was turned off.
      if (id === "speech" && statuses.speech.status === "ready") {
        setVoiceInputOff(false);
        onVoiceInput("on");
        return;
      }
      const controller = new AbortController();
      downloads.current.set(id, controller);
      set(id, { status: "downloading", fraction: 0 });
      const onProgress = (fraction: number) => {
        if (!controller.signal.aborted) set(id, { status: "downloading", fraction });
      };
      const run =
        id === "nano"
          ? actions.downloadNano(onProgress, controller.signal)
          : id === "voice"
            ? actions.downloadVoiceModel(onProgress, controller.signal)
            : actions.installSpeechPack().then((installed) => {
                if (!installed) throw new Error("Chrome didn't install the speech pack.");
              });
      run.then(
        () => {
          downloads.current.delete(id);
          set(id, { status: "ready" });
          if (id === "speech") {
            setVoiceInputOff(false);
            onVoiceInput("on");
          }
          onChanged?.();
        },
        (error: unknown) => {
          downloads.current.delete(id);
          if (controller.signal.aborted) return;
          console.warn(`Dakoro couldn't download ${id}.`, error);
          set(id, { status: "failed" });
        },
      );
    },
    [actions, onChanged, onVoiceInput, set, statuses.speech.status],
  );

  const models: ModelState[] = MODELS.map((model) => {
    const state = statuses[model.id];
    // The pack is here, but the user turned voice input off (a Skip).
    const off = model.id === "speech" && state.status === "ready" && voiceInput === "off";
    return { ...model, ...state, status: off ? "off" : state.status };
  });

  return { models, download };
}
