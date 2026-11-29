import type { Firestore } from "firebase/firestore";

/**
 * A small in-memory stand-in for the parts of `firebase/firestore` the session
 * store uses, so its transaction code runs in unit tests without the emulator.
 *
 * The transaction runner mimics the SDK's retry: `loseNextCommit()` applies the
 * writes and then runs the update function again, which is what happens when a
 * commit reaches Firestore but its response is lost.
 */

export type DocumentData = Record<string, unknown>;

export interface FakeDocumentRef {
  readonly kind: "doc";
  readonly path: string;
  readonly id: string;
}

interface FakeCollectionRef {
  readonly kind: "collection";
  readonly path: string;
}

interface FakeQuery {
  readonly kind: "query";
  readonly collection: FakeCollectionRef;
  readonly filters: ReadonlyArray<{ field: string; operator: string; value: unknown }>;
}

export interface FakeSnapshot {
  readonly id: string;
  readonly ref: FakeDocumentRef;
  exists(): boolean;
  data(): DocumentData | undefined;
  get(field: string): unknown;
}

interface FakeTransaction {
  get(ref: FakeDocumentRef): Promise<FakeSnapshot>;
  set(ref: FakeDocumentRef, data: DocumentData): void;
  update(ref: FakeDocumentRef, data: DocumentData): void;
  delete(ref: FakeDocumentRef): void;
}

type Write =
  | { kind: "set"; path: string; data: DocumentData }
  | { kind: "update"; path: string; data: DocumentData }
  | { kind: "delete"; path: string };

const SERVER_TIMESTAMP = Symbol("serverTimestamp");

function timestampAt(milliseconds: number): { toMillis(): number; toDate(): Date } {
  return { toMillis: () => milliseconds, toDate: () => new Date(milliseconds) };
}

function materialize(data: DocumentData, now: number): DocumentData {
  const next: DocumentData = {};
  for (const [key, value] of Object.entries(data)) {
    next[key] = value === SERVER_TIMESTAMP ? timestampAt(now) : value;
  }
  return next;
}

function pathOf(segments: readonly string[]): string {
  return segments.join("/");
}

export interface FakeFirestore {
  readonly sdk: typeof import("firebase/firestore");
  readonly db: Firestore;
  read(path: string): DocumentData | undefined;
  seed(path: string, data: DocumentData): void;
  remove(path: string): void;
  /** Applies the next transaction, then reruns its update function. */
  loseNextCommit(): void;
  /** How many times a document's snapshot listeners fired. */
  notifications(path: string): number;
  /** Documents returned by `getDocs`, plus one per existing `getDoc`. */
  reads(): number;
  /** Starts counting reads again. */
  resetReads(): void;
}

export function createFakeFirestore(options: { now?: () => number } = {}): FakeFirestore {
  const now = options.now ?? (() => Date.now());
  const docs = new Map<string, DocumentData>();
  const listeners = new Map<string, Set<(snapshot: FakeSnapshot) => void>>();
  const notified = new Map<string, number>();
  let loseCommit = false;
  let readCount = 0;

  function snapshot(path: string): FakeSnapshot {
    const data = docs.get(path);
    const id = path.slice(path.lastIndexOf("/") + 1);
    return {
      id,
      ref: { kind: "doc", path, id },
      exists: () => data !== undefined,
      data: () => data,
      get: (field) => data?.[field],
    };
  }

  function notify(path: string): void {
    notified.set(path, (notified.get(path) ?? 0) + 1);
    for (const listener of listeners.get(path) ?? []) listener(snapshot(path));
  }

  function apply(writes: readonly Write[]): void {
    for (const write of writes) {
      if (write.kind === "delete") {
        docs.delete(write.path);
        notify(write.path);
        continue;
      }
      const current = write.kind === "update" ? docs.get(write.path) : {};
      if (write.kind === "update" && current === undefined) {
        throw new Error(`No document to update at ${write.path}`);
      }
      docs.set(write.path, { ...current, ...materialize(write.data, now()) });
      notify(write.path);
    }
  }

  function runTransaction(
    _db: unknown,
    update: (transaction: FakeTransaction) => Promise<unknown>,
  ): Promise<unknown> {
    return (async () => {
      for (;;) {
        const writes: Write[] = [];
        const transaction: FakeTransaction = {
          async get(ref) {
            return snapshot(ref.path);
          },
          set(ref, data) {
            writes.push({ kind: "set", path: ref.path, data });
          },
          update(ref, data) {
            writes.push({ kind: "update", path: ref.path, data });
          },
          delete(ref) {
            writes.push({ kind: "delete", path: ref.path });
          },
        };
        const result = await update(transaction);
        apply(writes);
        if (!loseCommit) return result;
        loseCommit = false;
      }
    })();
  }

  function onSnapshot(
    ref: FakeDocumentRef,
    next: (value: FakeSnapshot) => void,
    _error?: (error: Error) => void,
  ): () => void {
    let set = listeners.get(ref.path);
    if (!set) {
      set = new Set();
      listeners.set(ref.path, set);
    }
    set.add(next);
    void Promise.resolve().then(() => {
      if (set?.has(next)) next(snapshot(ref.path));
    });
    return () => {
      set?.delete(next);
    };
  }

  function matches(
    data: DocumentData,
    filter: { field: string; operator: string; value: unknown },
  ) {
    const value = data[filter.field];
    if (filter.operator === "in") {
      return Array.isArray(filter.value) && filter.value.includes(value);
    }
    return value === filter.value;
  }

  function getDocs(target: FakeQuery | FakeCollectionRef) {
    const collection = target.kind === "query" ? target.collection : target;
    const filters = target.kind === "query" ? target.filters : [];
    const prefix = `${collection.path}/`;
    const matching: FakeSnapshot[] = [];
    for (const [path, data] of docs) {
      if (!path.startsWith(prefix)) continue;
      if (filters.some((filter) => !matches(data, filter))) continue;
      matching.push(snapshot(path));
    }
    readCount += matching.length;
    return {
      docs: matching,
      size: matching.length,
      forEach(callback: (value: FakeSnapshot) => void) {
        for (const value of matching) callback(value);
      },
    };
  }

  const sdk = {
    doc: (_db: unknown, ...segments: string[]): FakeDocumentRef => {
      if (segments.length === 0 || segments.length % 2 !== 0) {
        throw new Error(
          `Invalid document reference. Document references must have an even number of segments, but ${pathOf(segments)} has ${segments.length}.`,
        );
      }
      return {
        kind: "doc",
        path: pathOf(segments),
        id: segments[segments.length - 1] ?? "",
      };
    },
    collection: (_db: unknown, ...segments: string[]): FakeCollectionRef => ({
      kind: "collection",
      path: pathOf(segments),
    }),
    query: (
      collection: FakeCollectionRef,
      ...filters: Array<{ field: string; value: unknown }>
    ) => ({
      kind: "query",
      collection,
      filters,
    }),
    where: (field: string, operator: string, value: unknown) => ({ field, operator, value }),
    getDocs: async (target: FakeQuery | FakeCollectionRef) => getDocs(target),
    getDoc: async (ref: FakeDocumentRef) => {
      const value = snapshot(ref.path);
      if (value.exists()) readCount += 1;
      return value;
    },
    setDoc: async (ref: FakeDocumentRef, data: DocumentData) => {
      apply([{ kind: "set", path: ref.path, data }]);
    },
    updateDoc: async (ref: FakeDocumentRef, data: DocumentData) => {
      apply([{ kind: "update", path: ref.path, data }]);
    },
    runTransaction,
    onSnapshot,
    serverTimestamp: () => SERVER_TIMESTAMP,
    // Enough of the Firestore surface for casts in tests.
  } as unknown as typeof import("firebase/firestore");

  return {
    sdk,
    db: { __fake: true } as unknown as Firestore,
    read: (path) => docs.get(path),
    seed(path, data) {
      docs.set(path, materialize(data, now()));
      notify(path);
    },
    remove(path) {
      docs.delete(path);
      notify(path);
    },
    loseNextCommit() {
      loseCommit = true;
    },
    notifications: (path) => notified.get(path) ?? 0,
    reads: () => readCount,
    resetReads() {
      readCount = 0;
    },
  };
}
