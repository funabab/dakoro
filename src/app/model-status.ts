import { useSyncExternalStore } from "react";

/** PRD 9.10: whether the on-device models are loading or ready. */
export type ModelStatus = "loading" | "ready";

/**
 * The model status, in one small store so the sidebar can read it without
 * owning model loading. Model loading is not built yet: the app starts and
 * stays "ready" until the loader lands and calls `setModelStatus`. That keeps
 * the approved shell honest for now (nothing is actually loading) and gives
 * the loader one seam to write to.
 */
let status: ModelStatus = "ready";
const listeners = new Set<() => void>();

export function getModelStatus(): ModelStatus {
  return status;
}

export function setModelStatus(next: ModelStatus): void {
  if (next === status) return;
  status = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useModelStatus(): ModelStatus {
  return useSyncExternalStore(subscribe, getModelStatus, getModelStatus);
}
