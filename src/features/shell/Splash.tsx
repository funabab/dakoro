import { Spinner } from "@heroui/react";

/**
 * Shown while auth or the device checks resolve. It replaces the screen area
 * entirely, so the first frame never flashes the wrong screen (brief, routes).
 */
export function Splash() {
  return (
    <div aria-live="polite" className="app-splash" role="status">
      <Spinner aria-hidden="true" color="accent" size="lg" />
      <p className="text-body-l font-bold">Getting Dakoro ready…</p>
    </div>
  );
}
