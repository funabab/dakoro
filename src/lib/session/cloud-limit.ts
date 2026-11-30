/**
 * Where a session says the cloud model's limit was reached (PRD 9.6, 9.7).
 * The app runs on Firebase's free plan, so a live user can hit it. It is a
 * small store rather than part of the machine's context because two
 * different things report it (the screen watcher, and the judge adapter)
 * and one thing reads it (the session screen, to show the explanation).
 *
 * - `"watching"`: a frame reading was refused mid-session. The machine also
 *   ends the session as Interrupted; this says why.
 * - `"judge"`: the end judge was refused and nothing could stand in for it.
 *   The session goes on to "Did you finish?"; this says why Buddy is asking.
 */
export type CloudLimitKind = "watching" | "judge";

export interface CloudLimitStore {
  get(): CloudLimitKind | null;
  report(kind: CloudLimitKind): void;
  /** The person has read the explanation. */
  clear(): void;
  subscribe(listener: () => void): () => void;
}

export function createCloudLimitStore(): CloudLimitStore {
  let current: CloudLimitKind | null = null;
  const listeners = new Set<() => void>();
  const set = (next: CloudLimitKind | null) => {
    if (next === current) return;
    current = next;
    for (const listener of listeners) listener();
  };
  return {
    get: () => current,
    // A refused frame ends the session; a later judge refusal must not
    // replace that explanation with the lesser one.
    report: (kind) => set(current === "watching" ? current : kind),
    clear: () => set(null),
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
