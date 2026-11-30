/**
 * Which reader this device uses (PRD 8.2, TECH-STACK 7.4).
 *
 * - `"device"`: Gemini Nano reads the screen on the device. Nothing changes
 *   from before the cloud route existed.
 * - `"cloud"`: this browser has no Gemini Nano, so the screen's text is read
 *   and redacted on the device and only that text goes to the cloud.
 *
 * The app gate decides once its device checks have run, before any screen
 * that uses a model can open, and tells this module. It is a fact about the
 * browser, not a setting: nobody can choose the cloud on a device with Nano.
 */
export type ReaderRoute = "device" | "cloud";

let route: ReaderRoute = "device";
const listeners = new Set<() => void>();

export function readerRoute(): ReaderRoute {
  return route;
}

export function setReaderRoute(next: ReaderRoute): void {
  if (next === route) return;
  route = next;
  for (const listener of listeners) listener();
}

export function subscribeReaderRoute(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
