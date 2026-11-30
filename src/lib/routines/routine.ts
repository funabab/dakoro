import { z } from "zod";
import type { SessionMode, SessionPlace } from "~/features/session/machine/types";
import {
  choicesFromRule,
  type Schedule,
  type StoredSchedule,
  scheduleSchema,
  storedScheduleSchema,
} from "./schedule";

/**
 * A routine (PRD 9.11): a session setup on a schedule. `name` is the short
 * title lists and messages use ("Morning reading is due", "You missed Morning
 * reading"); the goal can be as long as any session's.
 *
 * The stored form keeps the schedule as an RFC 5545 rule with the first day,
 * time and the user's recorded zone (TECH-STACK 8), plus server timestamps and
 * the occurrence pinned while an edit lands in its join window.
 */

/** The session setup a routine carries, unchanged for every occurrence. */
export interface RoutineSetup {
  name: string;
  goal: string;
  where: SessionPlace;
  mode: SessionMode | null;
  minutes: number;
  keyNames: readonly string[];
}

/**
 * An occurrence that was already in its join window when the routine was
 * edited (PRD 9.11). Its setup is kept with it, because edits apply from the
 * next occurrence, so joining it still starts the session the user saw.
 */
export interface PinnedOccurrence extends RoutineSetup {
  occurrenceId: string;
  /** The occurrence's start, in milliseconds since the epoch. */
  start: number;
}

export interface Routine extends RoutineSetup {
  id: string;
  schedule: StoredSchedule;
  /** Firestore's server time, in milliseconds. */
  createdAt: number;
  /** Server time of the last edit; null until one. */
  updatedAt: number | null;
  /** Server time of the soft delete; a deleted routine keeps its history. */
  deletedAt: number | null;
  pinned: PinnedOccurrence | null;
}

/** Everything a routine owns besides its id and server times. */
export interface RoutineContent extends RoutineSetup {
  schedule: StoredSchedule;
  pinned: PinnedOccurrence | null;
}

/** What the editor hands to `saveRoutine`; filling a blank name is its job. */
export interface RoutineSaveInput {
  name?: string;
  goal: string;
  where: SessionPlace;
  minutes: number;
  /** The editor's choice; ignored (and stored as null) for an offline routine. */
  mode?: SessionMode | null;
  keyNames?: readonly string[];
  schedule: Schedule;
}

const sessionPlace = z.enum(["on-screen", "offline"]);
const sessionMode = z.enum(["relaxed", "focused", "locked-in"]);
/** The short title lists and messages use; the UI reads the same constant. */
export const ROUTINE_NAME_MAX = 40;
const routineName = z.string().trim().min(1).max(ROUTINE_NAME_MAX);
/** The editor may send a blank name, which the API fills from the goal. */
const routineNameInput = z.string().trim().max(ROUTINE_NAME_MAX);
const keyNamesSchema = z.array(z.string().trim().min(1).max(40)).max(5);
const minutesSchema = z.number().int().min(1).max(1440);

/** An on-screen routine needs a mode; an offline one never has one (PRD 9.4). */
function setupIsComplete(
  setup: { where: SessionPlace; mode: SessionMode | null },
  context: z.RefinementCtx,
): void {
  if (setup.where === "on-screen" && setup.mode === null) {
    context.addIssue({ code: "custom", message: "On-screen routines need a mode", path: ["mode"] });
  }
  if (setup.where === "offline" && setup.mode !== null) {
    context.addIssue({ code: "custom", message: "Offline routines have no mode", path: ["mode"] });
  }
}

export const pinnedOccurrenceSchema = z
  .object({
    occurrenceId: z.string().min(1).max(128),
    start: z.number().int().nonnegative(),
    name: routineName,
    goal: z.string().trim().min(1).max(2000),
    where: sessionPlace,
    mode: sessionMode.nullable(),
    minutes: minutesSchema,
    keyNames: keyNamesSchema,
  })
  .superRefine(setupIsComplete);

/** A routine as stored and read back. Server timestamps arrive as milliseconds. */
export const routineSchema = z
  .object({
    id: z.string().min(1).max(128),
    name: routineName,
    goal: z.string().trim().min(1).max(2000),
    where: sessionPlace,
    mode: sessionMode.nullable(),
    minutes: minutesSchema,
    keyNames: keyNamesSchema,
    schedule: storedScheduleSchema,
    createdAt: z.number().int().nonnegative(),
    updatedAt: z.number().int().nonnegative().nullable(),
    deletedAt: z.number().int().nonnegative().nullable(),
    pinned: pinnedOccurrenceSchema.nullable(),
  })
  .superRefine(setupIsComplete);

/** The fields the store writes; the id and the server times are the store's. */
export const routineContentSchema = z
  .object({
    name: routineName,
    goal: z.string().trim().min(1).max(2000),
    where: sessionPlace,
    mode: sessionMode.nullable(),
    minutes: minutesSchema,
    keyNames: keyNamesSchema,
    schedule: storedScheduleSchema,
    pinned: pinnedOccurrenceSchema.nullable(),
  })
  .superRefine(setupIsComplete);

/** What the editor fills in. A blank name becomes one made from the goal. */
export const routineSaveInputSchema = z
  .object({
    name: routineNameInput.optional(),
    goal: z.string().trim().min(1).max(2000),
    where: sessionPlace,
    minutes: minutesSchema,
    mode: sessionMode.nullable().optional(),
    keyNames: keyNamesSchema.optional(),
    schedule: scheduleSchema,
  })
  .superRefine((value, context) => {
    // The editor sends no mode for an offline routine; a mode that arrives
    // anyway is ignored rather than refusing the save. On screen one is
    // required.
    if (value.where === "on-screen" && (value.mode ?? null) === null) {
      context.addIssue({
        code: "custom",
        message: "On-screen routines need a mode",
        path: ["mode"],
      });
    }
  });

/**
 * The design branch's editor shape (`RoutineDraft` in
 * `src/features/routines/types.ts`): it says "device" where the stored routine says
 * "on-screen", and it always carries a mode. These two adapters keep the UI
 * lane from duplicating either mapping.
 */
export interface DesignRoutineDraft {
  name: string;
  goal: string;
  where: "device" | "offline";
  minutes: number;
  mode: SessionMode;
  schedule: Schedule;
}

/** The editor's draft as `saveRoutine` takes it. */
export function fromDesignDraft(draft: DesignRoutineDraft): RoutineSaveInput {
  return {
    name: draft.name,
    goal: draft.goal,
    where: draft.where === "device" ? "on-screen" : "offline",
    minutes: draft.minutes,
    mode: draft.where === "device" ? draft.mode : null,
    schedule: draft.schedule,
  };
}

/**
 * The mode an offline routine opens with in the editor: the setup's own
 * default (PRD 9.6, Relaxed), not a mode it ever stored. It only matters if
 * the user switches the routine back to this device.
 */
const UNSTORED_MODE: SessionMode = "relaxed";

/** A stored routine as the editor opens it; the schedule becomes its choices. */
export function toDesignDraft(routine: Routine): DesignRoutineDraft {
  if (routine.where === "on-screen" && routine.mode === null) {
    throw new Error("An on-screen routine needs a mode.");
  }
  return {
    name: routine.name,
    goal: routine.goal,
    where: routine.where === "on-screen" ? "device" : "offline",
    minutes: routine.minutes,
    mode: routine.mode ?? UNSTORED_MODE,
    schedule: choicesFromRule(routine.schedule),
  };
}

/**
 * A short name made from the goal, used until the user types one: the first
 * sentence, cut at a word boundary and marked with an ellipsis when long.
 */
export function nameFromGoal(goal: string, max = ROUTINE_NAME_MAX): string {
  const first = goal
    .trim()
    .split(/[\n.;,]/)
    .map((part) => part.trim())
    .find((part) => part.length > 0);
  const line = first || goal.trim();
  if (line.length <= max) return line;
  const cut = line.slice(0, max);
  const boundary = cut.lastIndexOf(" ");
  return `${cut.slice(0, boundary > 12 ? boundary : max).trimEnd()}…`;
}

/** The routine's own setup, without the schedule and timestamps. */
export function routineSetup(routine: Routine): RoutineSetup {
  return {
    name: routine.name,
    goal: routine.goal,
    where: routine.where,
    mode: routine.mode,
    minutes: routine.minutes,
    keyNames: routine.keyNames,
  };
}

/** True when the routine is not soft-deleted (PRD 9.11). */
export function isLive(routine: Routine): boolean {
  return routine.deletedAt === null;
}

/**
 * Occurrences count from the moment the routine was created, and after an edit
 * from the moment of the edit: "edits apply from the next occurrence" (PRD
 * 9.11). A pinned occurrence is the one exception and is handled separately.
 */
export function activeFrom(routine: Pick<Routine, "createdAt" | "updatedAt">): number {
  return Math.max(routine.createdAt, routine.updatedAt ?? 0);
}
