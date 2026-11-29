import "../app.css";
import "./preview.css";
import { Link, useSearch } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { SignInScreen } from "../auth/SignInScreen";
import { seedAt } from "../buddy/avatar";
import { BuddySetupStep } from "../onboarding/BuddySetupStep";
import { CannotRunNanoStep } from "../onboarding/CannotRunNanoStep";
import { DownloadStep } from "../onboarding/DownloadStep";
import type { DownloadPhase } from "../onboarding/download-progress/shared";
import { PromptApiMissingStep } from "../onboarding/PromptApiMissingStep";
import { type SpeechPhase, SpeechStep } from "../onboarding/SpeechStep";
import { ShellPreview } from "./ShellPreview";
import { NANO_RUN, useDownloadSimulation, VOICE_RUN } from "./useDownloadSimulation";

type Search = Record<string, string | undefined>;

/** Every screen and state in this slice, for the switcher and the report. */
export const PREVIEW_STATES: Record<string, readonly string[]> = {
  "sign-in": ["idle", "pending", "popup-blocked", "network"],
  "prompt-api": ["missing", "checking"],
  "cannot-run": ["storage", "hardware", "unknown"],
  nano: ["before", "starting", "42", "finishing", "done", "run"],
  voice: ["before", "starting", "42", "finishing", "done", "run"],
  speech: ["before", "installing", "done", "failed", "run"],
  buddy: ["default", "picked"],
  shell: ["full", "empty"],
};

/**
 * Dev-only design slice: `/preview/onboarding?screen=…&state=…`
 * (`&chrome=0` hides the switcher for screenshots). Static: no Firebase, no real checks.
 */
export default function OnboardingPreview() {
  // TanStack parses `state=42` and `chrome=0` as numbers: read everything as text.
  const raw = useSearch({ strict: false }) as Record<string, unknown>;
  const search: Search = Object.fromEntries(
    Object.entries(raw).map(([key, value]) => [key, value == null ? undefined : String(value)]),
  );
  const screen = search.screen && search.screen in PREVIEW_STATES ? search.screen : "sign-in";
  const state = search.state ?? PREVIEW_STATES[screen]?.[0];
  return (
    <>
      {screen === "shell" ? (
        <ShellPreview key={JSON.stringify(search)} search={search} />
      ) : (
        <Screen screen={screen} state={state} />
      )}
      {search.chrome === "0" ? null : <PreviewBar screen={screen} state={state} />}
    </>
  );
}

function initialSimState(state: string | undefined): { fraction: number; phase: DownloadPhase } {
  if (state === "starting" || state === "finishing" || state === "done") {
    return { fraction: state === "starting" ? 0 : 1, phase: state };
  }
  const percent = Number(state);
  if (Number.isFinite(percent) && percent > 0) {
    return { fraction: Math.min(100, percent) / 100, phase: "downloading" };
  }
  return { fraction: 0, phase: "starting" };
}

function Screen({ screen, state }: { screen: string; state?: string }) {
  switch (screen) {
    case "prompt-api":
      return <PromptApiMissingStep checking={state === "checking"} />;
    case "cannot-run":
      return (
        <CannotRunNanoStep
          reasons={state === "storage" ? ["storage"] : state === "hardware" ? ["graphics"] : []}
        />
      );
    case "speech":
      return <SpeechPreview key={state} state={state} />;
    case "buddy":
      return (
        <BuddySetupStep
          done={["nano-download", "voice-download", "speech"]}
          initial={
            state === "picked"
              ? {
                  name: "Tola",
                  avatar: { kind: "dicebear", style: "critters", seed: seedAt("critters", 8) },
                }
              : undefined
          }
          key={state}
        />
      );
    case "nano":
    case "voice":
      return <DownloadPreview key={`${screen}-${state}`} model={screen} state={state} />;
    default:
      return (
        <SignInScreen
          status={
            state === "pending"
              ? { kind: "pending" }
              : state === "popup-blocked" || state === "network"
                ? { kind: "error", reason: state }
                : { kind: "idle" }
          }
        />
      );
  }
}

function DownloadPreview({ model, state }: { model: "nano" | "voice"; state?: string }) {
  const sim = useDownloadSimulation(initialSimState(state));
  const run = model === "voice" ? VOICE_RUN : NANO_RUN;
  const { play } = sim;
  useEffect(() => {
    if (state === "run") play(run);
  }, [state, play, run]);
  return (
    <DownloadStep
      done={model === "voice" ? ["nano-download"] : []}
      fraction={sim.fraction}
      model={model}
      onDownload={() => play(run)}
      phase={state === "before" && sim.runId === 0 ? "before" : sim.phase}
    />
  );
}

/** `run` plays install → done; pressing Install does the same from `before`. */
function SpeechPreview({ state }: { state?: string }) {
  const start: SpeechPhase =
    state === "installing" || state === "done" || state === "failed" ? state : "before";
  const [phase, setPhase] = useState<SpeechPhase>(state === "run" ? "installing" : start);
  useEffect(() => {
    if (phase !== "installing" || state === "installing") return;
    const timer = setTimeout(() => setPhase("done"), 2600);
    return () => clearTimeout(timer);
  }, [phase, state]);
  return (
    <SpeechStep
      done={["nano-download", "voice-download"]}
      onInstall={() => setPhase("installing")}
      phase={phase}
    />
  );
}

function PreviewBar({ screen, state }: { screen: string; state?: string }) {
  return (
    <nav aria-label="Preview states" className="preview-bar">
      <span className="preview-bar__tag">Preview</span>
      {Object.keys(PREVIEW_STATES).map((name) => (
        <Link
          aria-current={name === screen ? "page" : undefined}
          key={name}
          search={{ screen: name }}
          to="/preview/onboarding"
        >
          {name}
        </Link>
      ))}
      <span className="preview-bar__tag">State</span>
      {PREVIEW_STATES[screen]?.map((name) => (
        <Link
          aria-current={name === state ? "page" : undefined}
          key={name}
          search={{ screen, state: name }}
          to="/preview/onboarding"
        >
          {name}
        </Link>
      ))}
    </nav>
  );
}
