import { useCallback, useEffect, useRef, useState } from "react";
import type { SaveState } from "./SettingsPage";
import type { SettingsSection } from "./types";

/** How long the "Saved" tick stays after a change. */
export const SAVED_MS = 1800;

export interface SaveStatus {
  save: SaveState;
  /** The section whose setting didn't save, while `save` is "failed". */
  failedIn: SettingsSection | undefined;
  /** Runs a save for a setting in `section` and reports how it went. */
  track(section: SettingsSection, write: () => Promise<void>): void;
  /** A save that was awaited elsewhere went through. */
  markSaved(): void;
  /** Sends the failed write again. */
  retry(): void;
}

/**
 * What Settings says about saving (PRD 9.15): a tick for a moment after a
 * change, or "Couldn't save" with a retry.
 *
 * The failure belongs to the section whose setting didn't save: only that
 * section says so, and its retry sends that same write again. Any save that
 * goes through afterwards clears it. The failed change was already put back
 * on screen, so nothing shown is left untrue; before, the notice sat over
 * every section until the page was reloaded (review).
 */
export function useSaveStatus(): SaveStatus {
  const [save, setSave] = useState<SaveState>("idle");
  const [failedIn, setFailedIn] = useState<SettingsSection>();
  const failed = useRef<{ section: SettingsSection; write: () => Promise<void> } | null>(null);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const markSaved = useCallback(() => {
    if (savedTimer.current) clearTimeout(savedTimer.current);
    failed.current = null;
    setFailedIn(undefined);
    setSave("saved");
    savedTimer.current = setTimeout(() => setSave("idle"), SAVED_MS);
  }, []);

  const track = useCallback(
    (section: SettingsSection, write: () => Promise<void>) => {
      write().then(markSaved, (error: unknown) => {
        console.error("Dakoro couldn't save the setting.", error);
        if (savedTimer.current) clearTimeout(savedTimer.current);
        failed.current = { section, write };
        setFailedIn(section);
        setSave("failed");
      });
    },
    [markSaved],
  );

  const retry = useCallback(() => {
    const last = failed.current;
    if (last) track(last.section, last.write);
  }, [track]);

  useEffect(
    () => () => {
      if (savedTimer.current) clearTimeout(savedTimer.current);
    },
    [],
  );

  return { save, failedIn, track, markSaved, retry };
}
