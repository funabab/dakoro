/**
 * A full page reload. PRD 9.2 reloads after a guest signs in to an existing
 * account so that account's settings (and the model loading they control)
 * take effect from the start. The one seam exists so tests can watch it
 * without jsdom trying to navigate.
 */
export function reloadApp(): void {
  window.location.reload();
}
