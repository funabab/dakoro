import type { SessionMode, SessionSetup } from "../dashboard/types";

const KEY = "dakoro.pending-session";

const MODES: readonly SessionMode[] = ["relaxed", "focused", "locked-in"];

/** Keeps the setup the user just made until the session screen reads it. */
export function rememberSessionSetup(setup: SessionSetup): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(setup));
  } catch {
    // Storage blocked: the placeholder then says it has no setup to show.
  }
}

function isSetup(value: unknown): value is SessionSetup {
  if (typeof value !== "object" || value === null) return false;
  const setup = value as Record<string, unknown>;
  return (
    typeof setup.goal === "string" &&
    (setup.where === "device" || setup.where === "offline") &&
    typeof setup.minutes === "number" &&
    Number.isFinite(setup.minutes) &&
    (setup.mode === undefined || MODES.includes(setup.mode as SessionMode)) &&
    Array.isArray(setup.keyNames) &&
    setup.keyNames.every((name) => typeof name === "string")
  );
}

/**
 * The setup made in the composer or the modal, for the session screen. The
 * session itself is built in the next batch; until then the screen only
 * proves what setup handed over, so nothing here is pretended to be a run.
 */
export function readSessionSetup(): SessionSetup | null {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isSetup(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
