import { ViewIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { InfoTip } from "../../../shared/InfoTip";
import { SESSION_TIPS } from "../tips";

/**
 * The quiet line under the clock while Buddy watches and has nothing to
 * say: the key names it looks for (PRD 9.6), with a tip on what they are.
 */
export function WatchingFor({ keyNames }: { keyNames: readonly string[] }) {
  return (
    <>
      <HugeiconsIcon aria-hidden="true" icon={ViewIcon} size={18} strokeWidth={1.8} />
      <span>Watching for {keyNames.join(" · ")}</span>
      <InfoTip content={SESSION_TIPS.watchingFor} label="Watching for" placement="right" />
    </>
  );
}

/** The guest reminder after a session (PRD 9.2), with why signing in helps. */
export function GuestNote() {
  return (
    <>
      <span>This session is saved in this browser only. Sign in to keep it.</span>
      <InfoTip content={SESSION_TIPS.guest} label="signing in" placement="right" />
    </>
  );
}
