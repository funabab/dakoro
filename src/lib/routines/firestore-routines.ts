import type { Firestore } from "firebase/firestore";
import type { RoutineActivityDraft, RoutineOccurrenceMark } from "./activity";
import { type Routine, type RoutineContent, routineContentSchema, routineSchema } from "./routine";

/**
 * Routines and their activity entries in Firestore (PRD 9.11, 9.12,
 * TECH-STACK 8.1). Paths:
 *
 * - `users/{uid}/routines/{routineId}`: one routine. Creating it stamps
 *   `createdAt`; every edit stamps `updatedAt`; deleting it is a soft delete
 *   that stamps `deletedAt` and keeps the record (and its history).
 * - `users/{uid}/activity/{entryId}`: created entries only. Skip and missed
 *   entries use an id made from the occurrence, so the store can create them
 *   at most once per occurrence.
 * - `users/{uid}/routineState/main`: when the app last looked, for catching up
 *   on missed occurrences.
 *
 * Every stored time is a `serverTimestamp()` and the rules require it to
 * equal `request.time` (TECH-STACK 8.1); the wrapper's clock is used only to
 * decide what is due.
 */

export interface RoutineStore {
  /** Every routine, soft-deleted ones included; the caller filters. */
  list(): Promise<Routine[]>;
  get(id: string): Promise<Routine | null>;
  create(id: string, content: RoutineContent): Promise<void>;
  /** Writes the edit and stamps `updatedAt`; `createdAt` and `deletedAt` stay. */
  update(id: string, content: RoutineContent): Promise<void>;
  /** A soft delete: the record stays for its past activity and sessions. */
  softDelete(id: string): Promise<void>;
  /** Drops an expired pinned occurrence without counting as an edit. */
  clearPin(id: string): Promise<void>;
  /** Creates each entry that doesn't exist yet; returns the ids it wrote. */
  logActivity(entries: readonly RoutineActivityDraft[]): Promise<string[]>;
  /** The skips and misses logged against these routines, one per occurrence. */
  occurrenceMarks(routineIds: readonly string[]): Promise<RoutineOccurrenceMark[]>;
  /** The occurrence ids already logged as skipped among these routines. */
  skippedOccurrenceIds(routineIds: readonly string[]): Promise<ReadonlySet<string>>;
  /** Which of these occurrences a session was started for, any outcome. */
  joinedOccurrenceIds(ids: readonly string[]): Promise<ReadonlySet<string>>;
  /** The last visit's server time in milliseconds, or null on the first. */
  getLastVisit(): Promise<number | null>;
  /** Records this visit, in the same server time the rules check. */
  touchLastVisit(): Promise<void>;
}

type FirestoreSdk = typeof import("firebase/firestore");

export interface FirestoreRoutineStoreOptions {
  /** Defaults to `getFirestoreDb()`. */
  getDb?: () => Promise<Firestore>;
  /** Defaults to the current signed-in user. */
  getUserId?: () => Promise<string | null> | string | null;
  /** Tests supply a stand-in for the SDK; the app imports the real one. */
  sdk?: FirestoreSdk;
  /**
   * Called for a stored routine the app can't read (a corrupt rule or zone, a
   * future shape). It is skipped rather than failing every list; defaults to
   * a console warning.
   */
  onUnreadableRoutine?: (id: string, error: Error) => void;
}

interface Resolved {
  db: Firestore;
  uid: string;
  sdk: FirestoreSdk;
}

function unauthenticated(): Error {
  return Object.assign(new Error("Sign in to use routines."), { code: "unauthenticated" });
}

/** A Firestore timestamp as milliseconds; accepts the fake's too. */
export function timestampMillis(value: unknown): number | null {
  if (typeof value === "number") return value;
  if (typeof value === "object" && value !== null) {
    const toMillis = (value as { toMillis?: unknown }).toMillis;
    if (typeof toMillis === "function") return (toMillis as () => number).call(value);
  }
  return null;
}

/** The document a routine is written as, apart from id and server times. */
export function routineData(content: RoutineContent): Record<string, unknown> {
  routineContentSchema.parse(content);
  return {
    name: content.name,
    goal: content.goal,
    where: content.where,
    mode: content.mode,
    minutes: content.minutes,
    keyNames: [...content.keyNames],
    schedule: { ...content.schedule },
    pinned: content.pinned ? { ...content.pinned, keyNames: [...content.pinned.keyNames] } : null,
  };
}

/** Read a routine document, converting server timestamps to milliseconds. */
export function routineFromData(id: string, data: Record<string, unknown>): Routine {
  const parsed = routineSchema.safeParse({
    ...data,
    id,
    createdAt: timestampMillis(data.createdAt),
    updatedAt: timestampMillis(data.updatedAt),
    deletedAt: timestampMillis(data.deletedAt),
  });
  if (!parsed.success) {
    throw new Error(`Routine ${id} is not in the shape Dakoro wrote: ${parsed.error.message}`);
  }
  return parsed.data;
}

function activityData(entry: RoutineActivityDraft, sdk: FirestoreSdk): Record<string, unknown> {
  return {
    kind: entry.kind,
    routineId: entry.routineId,
    routineName: entry.routineName,
    occurrenceId: entry.occurrenceId,
    occurrenceAt: entry.occurrenceAt,
    at: sdk.serverTimestamp(),
  };
}

/** Firestore's limit on the values one `in` query may take. */
const IN_CHUNK = 10;

function inChunks(values: readonly string[]): string[][] {
  const chunks: string[][] = [];
  for (let index = 0; index < values.length; index += IN_CHUNK) {
    chunks.push(values.slice(index, index + IN_CHUNK));
  }
  return chunks;
}

/** The default report for a routine the app can't read: skip it, say which. */
function defaultUnreadableRoutine(id: string, error: Error): void {
  console.warn(`Skipped routine ${id}: ${error.message}`);
}

export function createFirestoreRoutineStore(
  options: FirestoreRoutineStoreOptions = {},
): RoutineStore {
  let resolved: Promise<Resolved> | null = null;

  async function resolve(): Promise<Resolved> {
    const db = options.getDb ? await options.getDb() : await defaultDb();
    const uid = options.getUserId ? await options.getUserId() : await defaultUserId();
    if (!uid) throw unauthenticated();
    const sdk = options.sdk ?? (await import("firebase/firestore"));
    return { db, uid, sdk };
  }

  async function defaultDb(): Promise<Firestore> {
    const { getFirestoreDb } = await import("~/lib/firebase");
    return getFirestoreDb();
  }

  async function defaultUserId(): Promise<string | null> {
    const { getFirebase } = await import("~/lib/firebase");
    return getFirebase().auth.currentUser?.uid ?? null;
  }

  async function context(): Promise<Resolved> {
    if (!resolved) {
      resolved = resolve().catch((error: unknown) => {
        resolved = null;
        throw error;
      });
    }
    return resolved;
  }

  function routineDoc(ctx: Resolved, id: string) {
    return ctx.sdk.doc(ctx.db, "users", ctx.uid, "routines", id);
  }

  function activityCollection(ctx: Resolved) {
    return ctx.sdk.collection(ctx.db, "users", ctx.uid, "activity");
  }

  function stateDoc(ctx: Resolved) {
    return ctx.sdk.doc(ctx.db, "users", ctx.uid, "routineState", "main");
  }

  return {
    async list() {
      const ctx = await context();
      const snapshot = await ctx.sdk.getDocs(
        ctx.sdk.collection(ctx.db, "users", ctx.uid, "routines"),
      );
      const routines: Routine[] = [];
      for (const document of snapshot.docs) {
        try {
          routines.push(routineFromData(document.id, document.data() as Record<string, unknown>));
        } catch (error) {
          const reported = error instanceof Error ? error : new Error(String(error));
          (options.onUnreadableRoutine ?? defaultUnreadableRoutine)(document.id, reported);
        }
      }
      return routines;
    },

    async get(id) {
      const ctx = await context();
      const snapshot = await ctx.sdk.getDoc(routineDoc(ctx, id));
      if (!snapshot.exists()) return null;
      return routineFromData(id, snapshot.data() as Record<string, unknown>);
    },

    async create(id, content) {
      const ctx = await context();
      await ctx.sdk.setDoc(routineDoc(ctx, id), {
        ...routineData(content),
        id,
        createdAt: ctx.sdk.serverTimestamp(),
        updatedAt: null,
        deletedAt: null,
      });
    },

    async update(id, content) {
      const ctx = await context();
      await ctx.sdk.updateDoc(routineDoc(ctx, id), {
        ...routineData(content),
        id,
        updatedAt: ctx.sdk.serverTimestamp(),
      });
    },

    async softDelete(id) {
      const ctx = await context();
      await ctx.sdk.updateDoc(routineDoc(ctx, id), {
        deletedAt: ctx.sdk.serverTimestamp(),
      });
    },

    async clearPin(id) {
      const ctx = await context();
      await ctx.sdk.updateDoc(routineDoc(ctx, id), { pinned: null });
    },

    async logActivity(entries) {
      const ctx = await context();
      const written: string[] = [];
      for (const entry of entries) {
        const ref = ctx.sdk.doc(ctx.db, "users", ctx.uid, "activity", entry.id);
        const created = await ctx.sdk.runTransaction(ctx.db, async (transaction) => {
          const snapshot = await transaction.get(ref);
          if (snapshot.exists()) return false;
          transaction.set(ref, activityData(entry, ctx.sdk));
          return true;
        });
        if (created) written.push(entry.id);
      }
      return written;
    },

    async occurrenceMarks(routineIds) {
      const ctx = await context();
      const marks: RoutineOccurrenceMark[] = [];
      for (const routineIdsChunk of inChunks(routineIds)) {
        const snapshot = await ctx.sdk.getDocs(
          ctx.sdk.query(activityCollection(ctx), ctx.sdk.where("routineId", "in", routineIdsChunk)),
        );
        for (const document of snapshot.docs) {
          const kind = document.get("kind");
          if (kind !== "routine-skipped" && kind !== "routine-missed") continue;
          const routineId = document.get("routineId");
          const occurrenceId = document.get("occurrenceId");
          const occurrenceAt = document.get("occurrenceAt");
          if (
            typeof routineId === "string" &&
            typeof occurrenceId === "string" &&
            typeof occurrenceAt === "number"
          ) {
            marks.push({ routineId, kind, occurrenceId, occurrenceAt });
          }
        }
      }
      return marks;
    },

    async skippedOccurrenceIds(routineIds) {
      const ctx = await context();
      const ids = new Set<string>();
      // Skips are rare, misses are not: both filters are equality, so Firestore
      // serves them by merging single-field indexes and the log's misses are
      // never read (the dashboard runs this on every open).
      for (const routineIdsChunk of inChunks(routineIds)) {
        const snapshot = await ctx.sdk.getDocs(
          ctx.sdk.query(
            activityCollection(ctx),
            ctx.sdk.where("routineId", "in", routineIdsChunk),
            ctx.sdk.where("kind", "==", "routine-skipped"),
          ),
        );
        for (const document of snapshot.docs) {
          const occurrenceId = document.get("occurrenceId");
          if (typeof occurrenceId === "string") ids.add(occurrenceId);
        }
      }
      return ids;
    },

    async joinedOccurrenceIds(ids) {
      const ctx = await context();
      const joined = new Set<string>();
      for (const chunk of inChunks(ids)) {
        if (chunk.length === 0) continue;
        const snapshot = await ctx.sdk.getDocs(
          ctx.sdk.query(
            ctx.sdk.collection(ctx.db, "users", ctx.uid, "sessions"),
            ctx.sdk.where("routineOccurrenceId", "in", chunk),
          ),
        );
        for (const document of snapshot.docs) {
          const occurrenceId = document.get("routineOccurrenceId");
          if (typeof occurrenceId === "string") joined.add(occurrenceId);
        }
      }
      return joined;
    },

    async getLastVisit() {
      const ctx = await context();
      const snapshot = await ctx.sdk.getDoc(stateDoc(ctx));
      if (!snapshot.exists()) return null;
      return timestampMillis(snapshot.get("lastVisitAt"));
    },

    async touchLastVisit() {
      const ctx = await context();
      await ctx.sdk.setDoc(stateDoc(ctx), { lastVisitAt: ctx.sdk.serverTimestamp() });
    },
  };
}
