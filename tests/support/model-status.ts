import { useSyncExternalStore } from "react";
import { vi } from "vitest";
import type { ModelLoader, ModelStatus } from "~/lib/models/loader";

/**
 * A stand-in for `~/features/shell/model-status` in component tests: the real module
 * owns the app's one model loader, which reaches for Gemini Nano and the
 * voice model. A test replaces it with
 *
 *   vi.mock("../model-status", async () => (await import("#test/model-status")).modelStatusModule);
 *
 * and moves the status with `setTestModelStatus()`.
 */
let status: ModelStatus = "ready";
const listeners = new Set<() => void>();

export function setTestModelStatus(next: ModelStatus): void {
  status = next;
  for (const listener of listeners) listener();
}

export const testModelLoader = {
  status: () => status,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  configure: vi.fn(),
  start: vi.fn(),
  ensure: vi.fn(async () => true),
  hold: vi.fn(() => vi.fn()),
  stop: vi.fn(),
} satisfies ModelLoader;

/** Puts the stand-in back to a loaded model with no calls recorded. */
export function resetTestModelLoader(): void {
  status = "ready";
  testModelLoader.configure.mockClear();
  testModelLoader.start.mockClear();
  testModelLoader.ensure.mockClear();
  testModelLoader.ensure.mockImplementation(async () => true);
  testModelLoader.hold.mockClear();
  testModelLoader.stop.mockClear();
}

export const modelStatusModule = {
  appModelLoader: () => testModelLoader,
  useModelStatus: () =>
    useSyncExternalStore(
      testModelLoader.subscribe,
      () => status,
      () => status,
    ),
  useModelLoading: vi.fn(),
};
