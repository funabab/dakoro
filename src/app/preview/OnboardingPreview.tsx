import "../app.css";
import "./preview.css";
import { Link, useSearch } from "@tanstack/react-router";
import { useEffect } from "react";
import { SignInScreen } from "../auth/SignInScreen";
import { CannotRunNanoStep } from "../onboarding/CannotRunNanoStep";
import { DownloadStep } from "../onboarding/DownloadStep";
import type { DownloadPhase, ProgressSize } from "../onboarding/download-progress/shared";
import { PromptApiMissingStep } from "../onboarding/PromptApiMissingStep";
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
  shell: ["full", "empty"],
};

/**
 * Dev-only design slice: `/preview/onboarding?screen=…&state=…`
 * (`&size=s|m` and `&layout=1|2` on the download screens, `&chrome=0`
 * hides the switcher for screenshots). Static: no Firebase, no real checks.
 */
export default function OnboardingPreview() {
  // TanStack parses `state=42` and `chrome=0` as numbers: read everything as text.
  const raw = useSearch({ strict: false }) as Record<string, unknown>;
  const search: Search = Object.fromEntries(
    Object.entries(raw).map(([key, value]) => [key, value == null ? undefined : String(value)]),
  );
  const screen = search.screen && search.screen in PREVIEW_STATES ? search.screen : "sign-in";
  const state = search.state ?? PREVIEW_STATES[screen]?.[0];
  const size: ProgressSize = search.size === "s" ? "s" : "m";
  const layout = search.layout === "2" ? "2" : "1";
  return (
    <>
      {screen === "shell" ? (
        <ShellPreview key={JSON.stringify(search)} search={search} />
      ) : (
        <Screen layout={layout} screen={screen} size={size} state={state} />
      )}
      {search.chrome === "0" ? null : (
        <PreviewBar layout={layout} screen={screen} size={size} state={state} />
      )}
    </>
  );
}

type Layout = "1" | "2";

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

function Screen({
  screen,
  state,
  size,
  layout,
}: {
  screen: string;
  state?: string;
  size: ProgressSize;
  layout: Layout;
}) {
  switch (screen) {
    case "prompt-api":
      return <PromptApiMissingStep checking={state === "checking"} />;
    case "cannot-run":
      return (
        <CannotRunNanoStep
          reasons={state === "storage" ? ["storage"] : state === "hardware" ? ["graphics"] : []}
        />
      );
    case "nano":
    case "voice":
      return (
        <DownloadPreview
          key={`${screen}-${state}`}
          layout={layout}
          model={screen}
          size={size}
          state={state}
        />
      );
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

function DownloadPreview({
  model,
  state,
  size,
  layout,
}: {
  model: "nano" | "voice";
  state?: string;
  size: ProgressSize;
  layout: Layout;
}) {
  const sim = useDownloadSimulation(initialSimState(state));
  const run = model === "voice" ? VOICE_RUN : NANO_RUN;
  const { play } = sim;
  useEffect(() => {
    if (state === "run") play(run);
  }, [state, play, run]);
  return (
    <DownloadStep
      fraction={sim.fraction}
      layout={layout}
      model={model}
      onDownload={() => play(run)}
      phase={state === "before" && sim.runId === 0 ? "before" : sim.phase}
      size={size}
    />
  );
}

function PreviewBar({
  screen,
  state,
  size,
  layout,
}: {
  screen: string;
  state?: string;
  size: ProgressSize;
  layout: Layout;
}) {
  const download = screen === "nano" || screen === "voice";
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
          search={{ screen, state: name, ...(download ? { size, layout } : {}) }}
          to="/preview/onboarding"
        >
          {name}
        </Link>
      ))}
      {download ? (
        <>
          <span className="preview-bar__tag">Size</span>
          {(["s", "m"] as const).map((name) => (
            <Link
              aria-current={name === size ? "page" : undefined}
              key={name}
              search={{ screen, state, size: name, layout }}
              to="/preview/onboarding"
            >
              {name.toUpperCase()}
            </Link>
          ))}
          <span className="preview-bar__tag">Layout</span>
          {(["1", "2"] as const).map((name) => (
            <Link
              aria-current={name === layout ? "page" : undefined}
              key={name}
              search={{ screen, state, size, layout: name }}
              to="/preview/onboarding"
            >
              {name}
            </Link>
          ))}
        </>
      ) : null}
    </nav>
  );
}
