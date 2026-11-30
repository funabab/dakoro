import {
  type RoutineActivityDraft,
  type RoutineActivityEntry,
  type RoutineOccurrenceMark,
  routineActivityDraftSchema,
  routineActivityEntrySchema,
} from "~/lib/routines/activity";
import { createRoutineApi, type RoutineApi, type RoutineApiOptions } from "~/lib/routines/api";
import type { RoutineStore } from "~/lib/routines/firestore-routines";
import type { Routine, RoutineContent } from "~/lib/routines/routine";

/**
 * In-memory stand-ins for the routines store and API, exported from the app
 * (not a test file) so the routines page, the dashboard and Playwright can run
 * without Firestore (TECH-STACK 11).
 *
 * The fake keeps the real store's rules where they matter: server times come
 * from the injected clock, activity entries are never overwritten, and a
 * skip/missed entry exists once per occurrence.
 */

export interface FakeRoutineStoreOptions {
  /** The trusted clock. Defaults to `Date.now`. */
  now?: () => number;
  routines?: readonly Routine[];
  activity?: readonly RoutineActivityEntry[];
  lastVisit?: number | null;
  /** Occurrence ids a session was started for (joined). */
  joined?: Iterable<string>;
}

export interface FakeRoutineStore extends RoutineStore {
  readonly routines: Map<string, Routine>;
  readonly activity: RoutineActivityEntry[];
  lastVisit: number | null;
  readonly joined: Set<string>;
}

function cloneRoutine(routine: Routine): Routine {
  return {
    ...routine,
    keyNames: [...routine.keyNames],
    schedule: { ...routine.schedule },
    pinned: routine.pinned ? { ...routine.pinned, keyNames: [...routine.pinned.keyNames] } : null,
  };
}

export function createFakeRoutineStore(options: FakeRoutineStoreOptions = {}): FakeRoutineStore {
  const now = options.now ?? (() => Date.now());
  const routines = new Map(
    (options.routines ?? []).map((routine) => [routine.id, cloneRoutine(routine)]),
  );
  const activity = (options.activity ?? []).map((entry) => ({ ...entry }));
  const joined = new Set(options.joined ?? []);
  const store: FakeRoutineStore = {
    routines,
    activity,
    joined,
    lastVisit: options.lastVisit ?? null,

    async list() {
      return [...routines.values()].map(cloneRoutine);
    },

    async get(id) {
      const routine = routines.get(id);
      return routine ? cloneRoutine(routine) : null;
    },

    async create(id, content: RoutineContent) {
      if (routines.has(id)) throw new Error(`Routine ${id} already exists.`);
      routines.set(id, {
        ...content,
        keyNames: [...content.keyNames],
        schedule: { ...content.schedule },
        pinned: content.pinned
          ? { ...content.pinned, keyNames: [...content.pinned.keyNames] }
          : null,
        id,
        createdAt: now(),
        updatedAt: null,
        deletedAt: null,
      });
    },

    async update(id, content) {
      const routine = routines.get(id);
      if (!routine) throw new Error(`Routine ${id} does not exist.`);
      routines.set(id, {
        ...routine,
        ...content,
        keyNames: [...content.keyNames],
        schedule: { ...content.schedule },
        pinned: content.pinned
          ? { ...content.pinned, keyNames: [...content.pinned.keyNames] }
          : null,
        updatedAt: now(),
      });
    },

    async softDelete(id) {
      const routine = routines.get(id);
      if (!routine) throw new Error(`Routine ${id} does not exist.`);
      routines.set(id, { ...routine, deletedAt: now() });
    },

    async clearPin(id) {
      const routine = routines.get(id);
      if (!routine) return;
      routines.set(id, { ...routine, pinned: null });
    },

    async logActivity(entries: readonly RoutineActivityDraft[]) {
      const written: string[] = [];
      for (const draft of entries) {
        const entry = routineActivityDraftSchema.parse(draft);
        if (activity.some((existing) => existing.id === entry.id)) continue;
        const stored = routineActivityEntrySchema.parse({ ...entry, at: now() });
        activity.push(stored);
        written.push(entry.id);
      }
      return written;
    },

    async occurrenceMarks(routineIds) {
      const marks: RoutineOccurrenceMark[] = [];
      for (const entry of activity) {
        if (!routineIds.includes(entry.routineId)) continue;
        if (entry.kind !== "routine-skipped" && entry.kind !== "routine-missed") continue;
        if (entry.occurrenceId === null || entry.occurrenceAt === null) continue;
        marks.push({
          routineId: entry.routineId,
          kind: entry.kind,
          occurrenceId: entry.occurrenceId,
          occurrenceAt: entry.occurrenceAt,
        });
      }
      return marks;
    },

    async skippedOccurrenceIds(routineIds) {
      return new Set(
        activity
          .filter(
            (entry) =>
              routineIds.includes(entry.routineId) &&
              entry.kind === "routine-skipped" &&
              entry.occurrenceId !== null,
          )
          .map((entry) => entry.occurrenceId as string),
      );
    },

    async joinedOccurrenceIds(ids) {
      return new Set(ids.filter((id) => joined.has(id)));
    },

    async getLastVisit() {
      return store.lastVisit;
    },

    async touchLastVisit() {
      store.lastVisit = now();
    },
  };
  return store;
}

export interface FakeRoutineApiOptions extends FakeRoutineStoreOptions {
  timeZone?: string;
  joinWindowMinutes?: number;
  maxSessionMinutes?: number;
  newId?: () => string;
}

export interface FakeRoutineApi extends RoutineApi {
  readonly store: FakeRoutineStore;
}

export function createFakeRoutineApi(options: FakeRoutineApiOptions = {}): FakeRoutineApi {
  const now = options.now ?? (() => Date.now());
  const store = createFakeRoutineStore({ ...options, now });
  let next = 1;
  const apiOptions: RoutineApiOptions = {
    store,
    now,
    timeZone: options.timeZone ?? "Europe/Berlin",
    joinWindowMinutes: options.joinWindowMinutes ?? 10,
    newId: options.newId ?? (() => `routine-${next++}`),
  };
  if (options.maxSessionMinutes !== undefined) {
    apiOptions.maxSessionMinutes = options.maxSessionMinutes;
  }
  return Object.assign(createRoutineApi(apiOptions), { store });
}
