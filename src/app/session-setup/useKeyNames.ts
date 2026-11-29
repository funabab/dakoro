import { useEffect, useState } from "react";
import { prepareKeyNames } from "./setup";

/** How long after the last keystroke the key names are prepared. */
const PREPARE_MS = 600;

/**
 * The key names for the "Watching for" line (PRD 9.4): prepared from the
 * goal a moment after typing stops, then editable. Clearing every name
 * prepares them again from the goal.
 */
export function useKeyNames(goal: string) {
  const [prepared, setPrepared] = useState(goal);
  const [edited, setEdited] = useState<string[] | null>(null);

  useEffect(() => {
    if (prepared === goal) return;
    const timer = setTimeout(() => setPrepared(goal), PREPARE_MS);
    return () => clearTimeout(timer);
  }, [goal, prepared]);

  return {
    names: edited && edited.length > 0 ? edited : prepareKeyNames(prepared),
    preparing: prepared !== goal,
    setNames: setEdited,
  };
}
