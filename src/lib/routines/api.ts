import {
  changedEntryId,
  createdEntryId,
  deletedEntryId,
  missedEntryId,
  type RoutineActivityDraft,
  type RoutineOccurrenceMark,
  skipEntryId,
} from "./activity";
import type { RoutineStore } from "./firestore-routines";
import {
  canJoin,
  canSkip,
  countedStart,
  missedOccurrences,
  nextStart,
  occurrenceAt,
  occurrenceId,
  occurrenceStarts,
  occurrencesIn,
  previousStart,
  type RoutineOccurrence,
} from "./occurrences";
import {
  isLive,
  nameFromGoal,
  type PinnedOccurrence,
  type Routine,
  type RoutineContent,
  type RoutineSaveInput,
  routineSaveInputSchema,
} from "./routine";
import { ruleFromChoices, type StoredSchedule } from "./schedule";

/**
 * The small typed API the routines page and the dashboard call (PRD 9.11).
 * It owns the rules that are more than storage: filling a blank name from the
 * goal, turning the editor's choices into the stored rule, pinning an
 * occurrence that is already in its join window, refusing a skip after the
 * start, and logging each missed occurrence exactly once when the app opens.
 *
 * Time comes from the trusted clock (`now`), never the device's, and the zone
 * is the user's recorded one (TECH-STACK 8.1). A caller therefore does nothing
 * while offline: without a trusted time no time is recorded (PRD 9.18).
 */

export interface RoutineApiOptions {
  store: RoutineStore;
  /** The trusted clock's now, in milliseconds. */
  now: () => number;
  /** The user's recorded IANA zone (PRD 9.2). */
  timeZone: string;
  /** `VITE_JOIN_WINDOW_MINUTES` (PRD Appendix A). */
  joinWindowMinutes: number;
  /** `VITE_MAX_SESSION_MINUTES`; 180 by default. */
  maxSessionMinutes?: number;
  /** Tests and previews pin ids; the app uses a random UUID. */
  newId?: () => string;
}

export interface RoutineListingLast {
  kind: "routine-skipped" | "routine-missed";
  occurrenceId: string;
  /** The occurrence's scheduled start, in milliseconds since the epoch. */
  start: number;
}

/** One routine as the routines page lists it: with its next start and what last happened. */
export interface RoutineListing {
  routine: Routine;
  /** The next occurrence, with its setup and state; null when none is left. */
  next: RoutineOccurrence | null;
  /** The occurrence before `next` that was skipped or missed, if any. */
  last: RoutineListingLast | null;
}

export interface RoutineApi {
  listRoutines(): Promise<Routine[]>;
  /** Live routines with their next occurrence and the previous skip or miss. */
  listRoutineListings(): Promise<RoutineListing[]>;
  /** Creates a routine, or edits the one with `routineId`. */
  saveRoutine(input: RoutineSaveInput, routineId?: string): Promise<Routine>;
  deleteRoutine(routineId: string): Promise<void>;
  /** Occurrences in a range, without the skipped, joined or closed ones. */
  upcoming(range: { from: number; to: number }): Promise<RoutineOccurrence[]>;
  /** Logs the skip; refused once the occurrence has started (PRD 9.11). */
  skip(occurrence: Pick<RoutineOccurrence, "id" | "routineId" | "name" | "start">): Promise<void>;
  /**
   * Logs every occurrence whose join window closed since the last visit and
   * that wasn't joined or skipped, then records this visit (PRD 9.11). A check
   * with nothing to catch up records nothing, so an idle watcher tick stays
   * read-only.
   */
  catchUpMissed(): Promise<RoutineOccurrence[]>;
  /**
   * The routine's next start, or null when it has none left; skipped and joined
   * occurrences are passed over.
   */
  nextStart(routine: Routine): Promise<number | null>;
  /** True while the occurrence can be joined (PRD 9.11). */
  canJoin(occurrence: RoutineOccurrence, at?: number): boolean;
}

/** PRD 9.11: an occurrence can't be skipped once its start time has passed. */
export class SkipNotAllowedError extends Error {
  readonly code = "skip-not-allowed";

  constructor() {
    super("This occurrence has already started.");
    this.name = "SkipNotAllowedError";
  }
}

export class RoutineNotFoundError extends Error {
  readonly code = "routine-not-found";

  constructor(id: string) {
    super(`Routine ${id} does not exist.`);
    this.name = "RoutineNotFoundError";
  }
}

export class RoutineDeletedError extends Error {
  readonly code = "routine-deleted";

  constructor(id: string) {
    super(`Routine ${id} has been deleted.`);
    this.name = "RoutineDeletedError";
  }
}

/** A skip for an occurrence the routine never had, or an id that doesn't match it. */
export class OccurrenceNotScheduledError extends Error {
  readonly code = "occurrence-not-scheduled";

  constructor(start: number) {
    super(`This routine has no occurrence at ${new Date(start).toISOString()}.`);
    this.name = "OccurrenceNotScheduledError";
  }
}

export class RoutineTooLongError extends Error {
  readonly code = "routine-too-long";

  constructor(minutes: number, max: number) {
    super(`A routine is at most ${max} minutes; ${minutes} was given.`);
    this.name = "RoutineTooLongError";
  }
}

const DEFAULT_MAX_MINUTES = 180;
/** How many joined occurrences in a row a listing steps over before stopping. */
const MAX_JOINED_STEPS = 5;

function defaultNewId(): string {
  const uuid = globalThis.crypto?.randomUUID;
  if (typeof uuid === "function") return uuid.call(globalThis.crypto);
  return `routine_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/** The occurrence in its join window now, from either the rule or the pin. */
function dueOccurrence(routine: Routine, now: number, joinWindowMinutes: number) {
  const windowMs = joinWindowMinutes * 60_000;
  return occurrencesIn(routine, { from: now - windowMs, to: now }, { now, joinWindowMinutes }).find(
    (occurrence) => occurrence.state === "due",
  );
}

function pinnedFrom(occurrence: RoutineOccurrence): PinnedOccurrence {
  return {
    occurrenceId: occurrence.id,
    start: occurrence.start,
    name: occurrence.name,
    goal: occurrence.goal,
    where: occurrence.where,
    mode: occurrence.mode,
    minutes: occurrence.minutes,
    keyNames: [...occurrence.keyNames],
  };
}

function eventEntry(
  kind: RoutineActivityDraft["kind"],
  id: string,
  routineId: string,
  name: string,
): RoutineActivityDraft {
  return {
    id,
    kind,
    routineId,
    routineName: name,
    occurrenceId: null,
    occurrenceAt: null,
  };
}

/** The start instant named by an occurrence id (`<routineId>_<start>`). */
function startOfOccurrence(routineId: string, id: string): number | null {
  const prefix = `${routineId}_`;
  if (!id.startsWith(prefix)) return null;
  const start = Number(id.slice(prefix.length));
  return Number.isFinite(start) ? start : null;
}

export function createRoutineApi(options: RoutineApiOptions): RoutineApi {
  const now = options.now;
  const joinWindowMinutes = options.joinWindowMinutes;
  const maxMinutes = options.maxSessionMinutes ?? DEFAULT_MAX_MINUTES;
  const newId = options.newId ?? defaultNewId;

  function skippedStarts(marks: readonly RoutineOccurrenceMark[]): Set<number> {
    return new Set(
      marks.filter((mark) => mark.kind === "routine-skipped").map((mark) => mark.occurrenceAt),
    );
  }

  /** The marks of each routine, from one query shared by every listing. */
  function marksByRoutine(
    marks: readonly RoutineOccurrenceMark[],
  ): ReadonlyMap<string, RoutineOccurrenceMark[]> {
    const grouped = new Map<string, RoutineOccurrenceMark[]>();
    for (const mark of marks) {
      const routineMarks = grouped.get(mark.routineId);
      if (routineMarks) routineMarks.push(mark);
      else grouped.set(mark.routineId, [mark]);
    }
    return grouped;
  }

  /**
   * Logs the misses this routine already owes, without moving the last visit:
   * catch-up is idempotent by entry id, so the page's own catch-up will meet
   * the same occurrences again and write nothing. Called before an edit or a
   * delete, which change `activeFrom` or hide the routine, would otherwise
   * make those misses impossible to recover. `caught` says an occurrence was
   * due at all, so the catch-up knows it has something to record even when
   * every due occurrence was joined or skipped.
   */
  async function logMissesFor(
    routines: readonly Routine[],
    current = now(),
  ): Promise<{ logged: RoutineOccurrence[]; caught: boolean }> {
    const since = await options.store.getLastVisit();
    const candidates = routines.flatMap((routine) =>
      missedOccurrences(routine, { since, now: current, joinWindowMinutes }),
    );
    if (candidates.length === 0) return { logged: [], caught: false };
    const skipped = await options.store.skippedOccurrenceIds(routines.map((routine) => routine.id));
    const joined = await options.store.joinedOccurrenceIds(
      candidates.map((occurrence) => occurrence.id),
    );
    const logged = candidates.filter(
      (occurrence) => !skipped.has(occurrence.id) && !joined.has(occurrence.id),
    );
    const created = new Set(
      await options.store.logActivity(
        logged.map((occurrence) => ({
          id: missedEntryId(occurrence.routineId, occurrence.start),
          kind: "routine-missed" as const,
          routineId: occurrence.routineId,
          routineName: occurrence.name,
          occurrenceId: occurrence.id,
          occurrenceAt: occurrence.start,
        })),
      ),
    );
    return {
      logged: logged.filter((occurrence) =>
        created.has(missedEntryId(occurrence.routineId, occurrence.start)),
      ),
      caught: true,
    };
  }

  return {
    async listRoutines() {
      return (await options.store.list()).filter(isLive);
    },

    async listRoutineListings() {
      const current = now();
      const routines = (await options.store.list()).filter(isLive);
      if (routines.length === 0) return [];
      const marks = await options.store.occurrenceMarks(routines.map((routine) => routine.id));
      const byRoutine = marksByRoutine(marks);
      const entries = routines.map((routine) => {
        const routineMarks = byRoutine.get(routine.id) ?? [];
        const skipped = skippedStarts(routineMarks);
        return {
          routine,
          marks: routineMarks,
          skipped,
          nextAt: nextStart(routine, current, joinWindowMinutes, skipped),
        };
      });

      // The dashboard hides an occurrence a session was started for, so `next`
      // must step over it too (PRD 9.11); one query covers every listing.
      for (let step = 0; step < MAX_JOINED_STEPS; step++) {
        const candidates = entries.filter((entry) => entry.nextAt !== null);
        if (candidates.length === 0) break;
        const joined = await options.store.joinedOccurrenceIds(
          candidates.map((entry) => occurrenceId(entry.routine.id, entry.nextAt as number)),
        );
        let advanced = false;
        for (const entry of candidates) {
          const nextAt = entry.nextAt;
          if (nextAt === null || !joined.has(occurrenceId(entry.routine.id, nextAt))) continue;
          const excluded = new Set(entry.skipped).add(nextAt);
          entry.nextAt = nextStart(entry.routine, nextAt + 1, joinWindowMinutes, excluded);
          advanced = true;
        }
        if (!advanced) break;
      }

      const listings: RoutineListing[] = [];
      for (const entry of entries) {
        const { routine, marks: routineMarks, nextAt } = entry;
        // The occurrence right before `next`, when it was skipped or missed:
        // the design shows that line under "next" (RoutineListing.last), so a
        // miss the user has since joined must not reappear there.
        const before =
          nextAt === null
            ? null
            : previousStart(routine, nextAt, { now: current, joinWindowMinutes });
        const lastMark =
          before === null
            ? null
            : (routineMarks.find((mark) => mark.occurrenceAt === before) ?? null);
        listings.push({
          routine,
          next:
            nextAt === null
              ? null
              : occurrenceAt(routine, nextAt, { now: current, joinWindowMinutes }),
          last: lastMark
            ? {
                kind: lastMark.kind,
                occurrenceId: lastMark.occurrenceId,
                start: lastMark.occurrenceAt,
              }
            : null,
        });
      }
      return listings;
    },

    async saveRoutine(input, routineId) {
      const parsed = routineSaveInputSchema.parse(input);
      if (parsed.minutes > maxMinutes) {
        throw new RoutineTooLongError(parsed.minutes, maxMinutes);
      }

      const existing = routineId ? await options.store.get(routineId) : null;
      if (routineId && existing === null) throw new RoutineNotFoundError(routineId);
      if (existing?.deletedAt != null) throw new RoutineDeletedError(existing.id);

      // An edit moves occurrences forward to the edit time. Log what the old
      // rule already owed before that, or those misses would never be logged.
      if (existing) await logMissesFor([existing]);

      const name = parsed.name?.trim() || nameFromGoal(parsed.goal);
      if (!name) throw new Error("A routine needs a goal to make a name from.");
      const mode = parsed.where === "offline" ? null : parsed.mode;
      const keyNames = parsed.where === "offline" ? [] : [...(parsed.keyNames ?? [])];
      const schedule: StoredSchedule = {
        rule: ruleFromChoices(parsed.schedule),
        start: parsed.schedule.start,
        time: parsed.schedule.time,
        timeZone: options.timeZone,
      };
      // A new COUNT rule counts from the first day, so the first day becomes
      // the first occurrence the user actually gets (PRD 9.11). Otherwise a
      // routine created after today's time gives one occurrence fewer than
      // asked and its calendar starts with an event that already passed. An
      // edit leaves the start alone: the count keeps going, and the calendar
      // already exported does not move its end date.
      if (!existing) schedule.start = countedStart(schedule, now());
      const content: RoutineContent = {
        name,
        goal: parsed.goal,
        where: parsed.where,
        mode: mode ?? null,
        minutes: parsed.minutes,
        keyNames,
        schedule,
        pinned: null,
      };

      if (existing) {
        const due = dueOccurrence(existing, now(), joinWindowMinutes);
        // An occurrence already in its join window keeps the setup it had,
        // because edits apply from the next occurrence (PRD 9.11).
        content.pinned = due ? pinnedFrom(due) : null;
        await options.store.update(existing.id, content);
        await options.store.logActivity([
          eventEntry("routine-changed", changedEntryId(existing.id, now()), existing.id, name),
        ]);
        // Read back so the caller gets the server's updatedAt, not the clock's.
        return (await options.store.get(existing.id)) ?? { ...existing, ...content };
      }

      const id = routineId ?? newId();
      await options.store.create(id, content);
      await options.store.logActivity([
        eventEntry("routine-created", createdEntryId(id), id, name),
      ]);
      return (
        (await options.store.get(id)) ?? {
          ...content,
          id,
          createdAt: now(),
          updatedAt: null,
          deletedAt: null,
        }
      );
    },

    async deleteRoutine(routineId) {
      const routine = await options.store.get(routineId);
      if (routine === null || routine.deletedAt !== null) return;
      // A deleted routine returns no misses. Log them while it is still live.
      await logMissesFor([routine]);
      await options.store.softDelete(routineId);
      await options.store.logActivity([
        eventEntry("routine-deleted", deletedEntryId(routineId), routineId, routine.name),
      ]);
    },

    async upcoming(range) {
      const current = now();
      const routines = (await options.store.list()).filter(isLive);
      const occurrences = routines
        .flatMap((routine) => occurrencesIn(routine, range, { now: current, joinWindowMinutes }))
        .filter((occurrence) => occurrence.state !== "closed")
        .sort((a, b) => a.start - b.start);
      if (occurrences.length === 0) return [];
      const skipped = await options.store.skippedOccurrenceIds(
        routines.map((routine) => routine.id),
      );
      const joined = await options.store.joinedOccurrenceIds(occurrences.map((one) => one.id));
      return occurrences.filter(
        (occurrence) => !skipped.has(occurrence.id) && !joined.has(occurrence.id),
      );
    },

    async skip(occurrence) {
      const routine = await options.store.get(occurrence.routineId);
      if (routine === null) throw new RoutineNotFoundError(occurrence.routineId);
      if (!isLive(routine)) throw new RoutineDeletedError(occurrence.routineId);
      const current = now();
      if (!canSkip(occurrence.start, current)) throw new SkipNotAllowedError();
      const scheduled = occurrenceStarts(
        routine,
        { from: occurrence.start, to: occurrence.start },
        { now: current, joinWindowMinutes },
      ).includes(occurrence.start);
      if (!scheduled || occurrence.id !== occurrenceId(routine.id, occurrence.start)) {
        throw new OccurrenceNotScheduledError(occurrence.start);
      }
      await options.store.logActivity([
        {
          id: skipEntryId(occurrence.routineId, occurrence.start),
          kind: "routine-skipped",
          routineId: occurrence.routineId,
          routineName: routine.name,
          occurrenceId: occurrence.id,
          occurrenceAt: occurrence.start,
        },
      ]);
    },

    async catchUpMissed() {
      const current = now();
      const routines = (await options.store.list()).filter(isLive);
      const { logged, caught } = await logMissesFor(routines, current);

      // Record the visit only after the misses are written, so a failed write
      // is retried on the next open. A check with nothing due writes nothing:
      // the watcher runs it every five minutes and an idle tick is not a visit
      // to record. Entries are idempotent by id.
      if (caught) await options.store.touchLastVisit();

      // A pin only lives until its window closes; clearing it is housekeeping,
      // never an edit, so it leaves updatedAt alone. A failure here leaves the
      // stale pin for the next open and never fails the catch-up.
      const windowMs = joinWindowMinutes * 60_000;
      for (const routine of routines) {
        if (routine.pinned && routine.pinned.start + windowMs <= current) {
          try {
            await options.store.clearPin(routine.id);
          } catch {
            // Best effort; the pin is ignored once its window has closed.
          }
        }
      }

      return logged;
    },

    async nextStart(routine) {
      const current = now();
      // Only skips matter here; asking for every skip and miss would read the
      // routine's whole history for the page's next start. The store returns
      // occurrence ids; `nextStart` excludes starts.
      const skippedIds = await options.store.skippedOccurrenceIds([routine.id]);
      const skipped = new Set<number>();
      for (const id of skippedIds) {
        const start = startOfOccurrence(routine.id, id);
        if (start !== null) skipped.add(start);
      }
      let nextAt = nextStart(routine, current, joinWindowMinutes, skipped);
      for (let step = 0; nextAt !== null && step < MAX_JOINED_STEPS; step++) {
        const id = occurrenceId(routine.id, nextAt);
        const joined = await options.store.joinedOccurrenceIds([id]);
        if (!joined.has(id)) break;
        nextAt = nextStart(routine, nextAt + 1, joinWindowMinutes, new Set(skipped).add(nextAt));
      }
      return nextAt;
    },

    // The page turns a due occurrence into Join; the API exposes the same
    // check so the button and the session agree.
    canJoin(occurrence, at) {
      return canJoin(occurrence, at ?? now());
    },
  };
}
