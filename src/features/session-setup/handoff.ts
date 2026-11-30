import type { SessionMode, SessionSetup } from "../dashboard/types";

const KEY = "dakoro.pending-session";
const ROUTINE_KEY = "dakoro.pending-routine";

const MODES: readonly SessionMode[] = ["relaxed", "focused", "locked-in"];

const listeners = new Set<() => void>();
let version = 0;

/**
 * Keeps the setup the user just made until the session screen reads it. Any
 * screen showing that setup is told, so starting again from the sidebar while
 * already on `/app/session` refreshes the summary instead of leaving the old
 * one up (the route does not remount).
 */
export function rememberSessionSetup(setup: SessionSetup): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(setup));
    // A composer start is the newer intent; an old routine join must not
    // take it over when the session screen arrives.
    window.sessionStorage.removeItem(ROUTINE_KEY);
  } catch {
    // Storage blocked: the session screen then says it has no setup to show.
  }
  version += 1;
  for (const listener of listeners) listener();
}

/** The session screen subscribes so a replaced setup re-renders it. */
export function subscribeSessionSetup(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The snapshot for `useSyncExternalStore`: a number, stable between changes. */
export function sessionSetupVersion(): number {
  return version;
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
 * session route reads it once, then runs the machine.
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

/**
 * A routine occurrence joining a session (PRD 9.4, 9.11): the saved setup
 * and the occurrence it came from. The routines screen calls this and opens
 * /app/session; the session screen stubs the entry point until routines
 * land in their own batch.
 */
export interface RoutineSessionHandoff {
  occurrenceId: string;
  /** The routine's short name, used as the session's title. */
  name: string;
  setup: SessionSetup;
}

export function rememberRoutineSession(handoff: RoutineSessionHandoff): void {
  try {
    window.sessionStorage.setItem(ROUTINE_KEY, JSON.stringify(handoff));
    // The routine join replaces any composer setup left in this tab.
    window.sessionStorage.removeItem(KEY);
  } catch {
    // Storage blocked: the session screen will say there is no setup.
  }
}

function isRoutineHandoff(value: unknown): value is RoutineSessionHandoff {
  if (typeof value !== "object" || value === null) return false;
  const handoff = value as Record<string, unknown>;
  return (
    typeof handoff.occurrenceId === "string" &&
    handoff.occurrenceId.length > 0 &&
    typeof handoff.name === "string" &&
    handoff.name.trim().length > 0 &&
    isSetup(handoff.setup)
  );
}

export function readRoutineSession(): RoutineSessionHandoff | null {
  try {
    const raw = window.sessionStorage.getItem(ROUTINE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isRoutineHandoff(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** What the session screen starts from: a setup, or a routine occurrence. */
export type SessionHandoff =
  | { kind: "setup"; setup: SessionSetup }
  | ({ kind: "routine" } & RoutineSessionHandoff);

/**
 * A routine join wins over a leftover composer setup. The hand-off is read
 * once: a revisit or a reload must show that there is no session here, not
 * start the previous goal again.
 */
export function readSessionHandoff(): SessionHandoff | null {
  const routine = readRoutineSession();
  if (routine) return { kind: "routine", ...routine };
  const setup = readSessionSetup();
  return setup ? { kind: "setup", setup } : null;
}

/** Drops both stored hand-offs once the session screen has taken one. */
export function consumeSessionHandoff(): void {
  try {
    window.sessionStorage.removeItem(KEY);
    window.sessionStorage.removeItem(ROUTINE_KEY);
  } catch {
    // Storage blocked: there was nothing to read either.
  }
}
