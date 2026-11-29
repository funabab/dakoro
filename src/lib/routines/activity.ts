import { z } from "zod";
import { ROUTINE_NAME_MAX } from "./routine";

/**
 * Activity entries for routines (PRD 9.12): created, changed, deleted, skipped
 * and missed. The activity log is permanent, so entries are created and never
 * updated or deleted; a soft-deleted routine keeps every entry it made.
 *
 * Skipped and missed entries have a deterministic id built from the routine
 * and the occurrence's start, and the store creates them only if they are
 * missing. Opening the app twice, or two tabs recording the same missed
 * occurrence, therefore leaves exactly one entry per occurrence.
 */

export const routineActivityKindSchema = z.enum([
  "routine-created",
  "routine-changed",
  "routine-deleted",
  "routine-skipped",
  "routine-missed",
]);

export type RoutineActivityKind = z.infer<typeof routineActivityKindSchema>;

export interface RoutineActivityDraft {
  id: string;
  kind: RoutineActivityKind;
  routineId: string;
  routineName: string;
  /** The occurrence's id, for skipped and missed entries. */
  occurrenceId: string | null;
  /** The occurrence's scheduled start in milliseconds, for skipped and missed. */
  occurrenceAt: number | null;
}

export interface RoutineActivityEntry extends RoutineActivityDraft {
  /** Firestore's server time when the entry was written, in milliseconds. */
  at: number;
}

/** A skip or a miss already logged for one occurrence, without the rest of the entry. */
export interface RoutineOccurrenceMark {
  /** The routine the entry belongs to, so a shared query can group its marks. */
  routineId: string;
  kind: "routine-skipped" | "routine-missed";
  occurrenceId: string;
  /** The occurrence's scheduled start, in milliseconds since the epoch. */
  occurrenceAt: number;
}

const routineId = z.string().min(1).max(128);
const routineName = z.string().trim().min(1).max(ROUTINE_NAME_MAX);
const occurrencePart = {
  occurrenceId: routineId.nullable(),
  occurrenceAt: z.number().int().nonnegative().nullable(),
};

export const routineActivityDraftSchema = z
  .object({
    id: z.string().min(1).max(128),
    kind: routineActivityKindSchema,
    routineId,
    routineName,
    ...occurrencePart,
  })
  .superRefine((value, context) => {
    const perOccurrence = value.kind === "routine-skipped" || value.kind === "routine-missed";
    if (perOccurrence && (value.occurrenceId === null || value.occurrenceAt === null)) {
      context.addIssue({
        code: "custom",
        message: "Skipped and missed entries name their occurrence",
        path: ["occurrenceId"],
      });
    }
    if (!perOccurrence && (value.occurrenceId !== null || value.occurrenceAt !== null)) {
      context.addIssue({
        code: "custom",
        message: "Only skipped and missed entries name an occurrence",
        path: ["occurrenceId"],
      });
    }
  });

export const routineActivityEntrySchema = routineActivityDraftSchema.and(
  z.object({ at: z.number().int().nonnegative() }),
);

/** The id of the one skip entry for an occurrence. */
export function skipEntryId(routineId: string, start: number): string {
  return `skip_${routineId}_${start}`;
}

/** The id of the one missed entry for an occurrence. */
export function missedEntryId(routineId: string, start: number): string {
  return `miss_${routineId}_${start}`;
}

/** The id of the one "created" entry for a routine. */
export function createdEntryId(routineId: string): string {
  return `created_${routineId}`;
}

/** The id of the one "deleted" entry for a routine. */
export function deletedEntryId(routineId: string): string {
  return `deleted_${routineId}`;
}

let counter = 0;

/**
 * A fresh id for a "changed" entry. Two edits in the same millisecond still
 * differ, so the permanent log keeps both.
 */
export function changedEntryId(routineId: string, now: number): string {
  counter = (counter + 1) % 10_000;
  const random = Math.random().toString(36).slice(2, 8);
  return `changed_${routineId}_${now}_${counter}_${random}`;
}
