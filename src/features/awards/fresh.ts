/**
 * Awards a session has just celebrated, kept for this tab until Achievements
 * is next opened, so they carry the "New" chip there (PRD 9.14). The
 * dashboard's carousel hands its ids over in the link; a session's end has no
 * link to Achievements, so its ids wait here instead. Seen-ness is still the
 * account's `seenAt`; this only says which badges to point out, once.
 */
const KEY = "dakoro-fresh-awards";

function read(): string[] {
  try {
    const stored: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? "[]");
    return Array.isArray(stored) ? stored.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/** Adds ids to the ones waiting; never throws (private windows, no storage). */
export function rememberFreshAwards(ids: readonly string[]): void {
  if (ids.length === 0) return;
  try {
    sessionStorage.setItem(KEY, JSON.stringify([...new Set([...read(), ...ids])]));
  } catch {
    // Without storage the awards are still earned and seen; only the chip is lost.
  }
}

/** The waiting ids, handed over once. */
export function takeFreshAwards(): string[] {
  const ids = read();
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
  return ids;
}
