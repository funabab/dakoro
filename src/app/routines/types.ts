import type { SessionMode, SessionPlace } from "../dashboard/types";
import type { Schedule } from "./schedule";

/**
 * A routine (PRD 9.11): a session setup on a schedule. `name` is the short
 * title the app uses in lists and messages ("Morning reading is due");
 * the goal can be as long as any session's.
 */
export interface Routine {
  id: string;
  name: string;
  goal: string;
  where: SessionPlace;
  minutes: number;
  /** On this device only. */
  mode?: SessionMode;
  keyNames: readonly string[];
  schedule: Schedule;
}

/** A routine as the routines page lists it: with its next start and what last happened. */
export interface RoutineListing extends Routine {
  /** The next start in words, e.g. "Tomorrow, 07:00". */
  next: string;
  /** In its join window now (PRD 9.11): highlighted, with Join. */
  due?: boolean;
  /** Minutes left in the join window, when due. */
  closesIn?: number;
  /** The occurrence before `next`, when it was skipped or missed. */
  last?: { kind: "skipped" | "missed"; label: string };
}

/** What the editor is filling in. */
export interface RoutineDraft {
  name: string;
  goal: string;
  where: SessionPlace;
  minutes: number;
  mode: SessionMode;
  schedule: Schedule;
}

/** A short name made from the goal, used until the user types one. */
export function nameFromGoal(goal: string, max = 32) {
  const line =
    goal
      .trim()
      .split(/[\n.;,]/)[0]
      ?.trim() ?? "";
  if (line.length <= max) return line;
  const cut = line.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 12 ? cut.lastIndexOf(" ") : max).trimEnd()}…`;
}
