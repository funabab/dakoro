import { useState } from "react";
import type { SessionSetup } from "../dashboard/types";
import { SetupComposer } from "../session-setup/SetupComposer";
import type { SetupDraft } from "../session-setup/setup";

const GOAL = "Finish lesson 4 on the course page";

function Option({
  variant,
  title,
  note,
  state,
}: {
  variant: "chips" | "tray";
  title: string;
  note: string;
  state?: string;
}) {
  const [draft, setDraft] = useState<SetupDraft>({
    goal: state === "empty" ? "" : GOAL,
    where: state === "offline-task" ? "offline" : "device",
    minutes: 25,
    mode: "relaxed",
  });
  const [sent, setSent] = useState<SessionSetup | null>(null);
  return (
    <div className="setup-compare__option">
      <h2>{title}</h2>
      <p>{note}</p>
      <SetupComposer
        draft={draft}
        initialTrayOpen
        maxMinutes={180}
        onDraftChange={setDraft}
        onStart={setSent}
        running={state === "running" ? "Thesis chapter 3" : undefined}
        variant={variant}
        voice
      />
      {sent ? <pre className="dash-later__code">{JSON.stringify(sent, null, 2)}</pre> : null}
    </div>
  );
}

/** The two setup variants side by side: `?screen=setup&state=typed|empty|offline-task|running`. */
export function SetupCompare({ state }: { state?: string }) {
  return (
    <main className="setup-compare" id="main">
      <Option
        key={`a-${state}`}
        note="Recommended. Send starts the session."
        state={state}
        title="A · Chips in the composer"
        variant="chips"
      />
      <Option
        key={`b-${state}`}
        note="Send opens the tray, then Start session."
        state={state}
        title="B · Tray under the goal"
        variant="tray"
      />
    </main>
  );
}
