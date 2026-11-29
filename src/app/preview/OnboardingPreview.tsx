import "../app.css";
import "./preview.css";
import { Link, useSearch } from "@tanstack/react-router";
import { useEffect } from "react";
import { type SignInDirection, SignInScreen } from "../auth/SignInScreen";
import { CannotRunNanoStep } from "../onboarding/CannotRunNanoStep";
import { NanoDownloadStep, type ProgressConcept } from "../onboarding/NanoDownloadStep";
import { PromptApiMissingStep } from "../onboarding/PromptApiMissingStep";
import { initialSimState, ProgressConcepts } from "./ProgressConcepts";
import { ShellPreview } from "./ShellPreview";
import { NANO_RUN, useDownloadSimulation } from "./useDownloadSimulation";

type Search = Record<string, string | undefined>;

/** Every screen and state in this slice, for the switcher and the report. */
export const PREVIEW_STATES: Record<string, readonly string[]> = {
  "sign-in": ["idle", "pending", "popup-blocked", "network"],
  "prompt-api": ["missing", "checking"],
  "cannot-run": ["storage", "hardware", "unknown"],
  nano: ["before", "starting", "42", "finishing", "done", "run"],
  "progress-concepts": ["42", "starting", "finishing", "done"],
  shell: ["full", "empty"],
};

/**
 * Dev-only design slice: `/preview/onboarding?screen=…&state=…`
 * (`&concept=brush|trail|jar` on the Nano screen, `&chrome=0` hides the
 * switcher for screenshots). Static: no Firebase, no real checks.
 */
export default function OnboardingPreview() {
  // TanStack parses `state=42` and `chrome=0` as numbers: read everything as text.
  const raw = useSearch({ strict: false }) as Record<string, unknown>;
  const search: Search = Object.fromEntries(
    Object.entries(raw).map(([key, value]) => [key, value == null ? undefined : String(value)]),
  );
  const screen = search.screen && search.screen in PREVIEW_STATES ? search.screen : "sign-in";
  const state = search.state ?? PREVIEW_STATES[screen]?.[0];
  const concept = (["brush", "trail", "jar"] as const).find((c) => c === search.concept) ?? "trail";
  const direction = (["a", "b", "c"] as const).find((d) => d === search.direction) ?? "a";
  return (
    <>
      {screen === "shell" ? (
        <ShellPreview key={JSON.stringify(search)} search={search} />
      ) : (
        <Screen concept={concept} direction={direction} screen={screen} state={state} />
      )}
      {search.chrome === "0" ? null : (
        <PreviewBar
          concept={concept}
          direction={direction}
          screen={screen}
          sidebar={search.sidebar === "b" ? "b" : "a"}
          state={state}
        />
      )}
    </>
  );
}

function Screen({
  screen,
  state,
  concept,
  direction,
}: {
  screen: string;
  state?: string;
  concept: ProgressConcept;
  direction: SignInDirection;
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
      return <NanoPreview concept={concept} key={`${state}-${concept}`} state={state} />;
    case "progress-concepts":
      return <ProgressConcepts state={state} />;
    default:
      return (
        <SignInScreen
          direction={direction}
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

function NanoPreview({ state, concept }: { state?: string; concept: ProgressConcept }) {
  const sim = useDownloadSimulation(
    state === "before" || state === "run"
      ? { fraction: 0, phase: "starting" }
      : initialSimState(state),
  );
  const { play } = sim;
  useEffect(() => {
    if (state === "run") play(NANO_RUN);
  }, [state, play]);
  return (
    <NanoDownloadStep
      concept={concept}
      fraction={sim.fraction}
      onDownload={() => play(NANO_RUN)}
      phase={state === "before" && sim.runId === 0 ? "before" : sim.phase}
    />
  );
}

function PreviewBar({
  screen,
  state,
  concept,
  direction,
  sidebar,
}: {
  screen: string;
  state?: string;
  concept: ProgressConcept;
  direction: SignInDirection;
  sidebar: string;
}) {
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
          search={{
            screen,
            state: name,
            concept: screen === "nano" ? concept : undefined,
            direction: screen === "sign-in" ? direction : undefined,
            sidebar: screen === "shell" ? sidebar : undefined,
          }}
          to="/preview/onboarding"
        >
          {name}
        </Link>
      ))}
      {screen === "shell" ? (
        <>
          <span className="preview-bar__tag">Sidebar</span>
          {(["a", "b"] as const).map((name) => (
            <Link
              aria-current={name === sidebar ? "page" : undefined}
              key={name}
              search={{ screen, state, sidebar: name }}
              to="/preview/onboarding"
            >
              {name.toUpperCase()}
            </Link>
          ))}
        </>
      ) : null}
      {screen === "sign-in" ? (
        <>
          <span className="preview-bar__tag">Direction</span>
          {(["a", "b", "c"] as const).map((name) => (
            <Link
              aria-current={name === direction ? "page" : undefined}
              key={name}
              search={{ screen, state, direction: name }}
              to="/preview/onboarding"
            >
              {name.toUpperCase()}
            </Link>
          ))}
        </>
      ) : null}
      {screen === "nano" ? (
        <>
          <span className="preview-bar__tag">Concept</span>
          {(["brush", "trail", "jar"] as const).map((name) => (
            <Link
              aria-current={name === concept ? "page" : undefined}
              key={name}
              search={{ screen, state, concept: name }}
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
