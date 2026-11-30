import { type ZoneChange, zoneAt } from "~/lib/progress/dates";

/**
 * The recorded time zone as Settings shows it (PRD 9.15): the zone, whether a
 * change is waiting for tomorrow, and when the next change is allowed. The
 * limit itself is enforced by `firestore.rules`; this only says it in words.
 */

const DAY_MS = 86_400_000;

export interface TimeZoneView {
  /** The recorded zone: the newest choice, even while it waits for tomorrow. */
  zone: string;
  /** The zone days are counted in right now. */
  zoneInForce: string;
  /** True while a change made today has not taken effect yet. */
  pending: boolean;
  /** When another change is allowed; null when one is allowed now. */
  lockedUntil: number | null;
  /** If changed now, when the following change would be allowed. */
  nextAfterChange: number;
}

export function timeZoneView(input: {
  zone: string;
  history: readonly ZoneChange[];
  /** Server time of the last change; null when it never changed. */
  changedAt: number | null;
  /** The trusted clock's now. */
  now: number;
  /** `VITE_TIME_ZONE_CHANGE_DAYS`. */
  intervalDays: number;
}): TimeZoneView {
  const { zone, history, changedAt, now, intervalDays } = input;
  const interval = intervalDays * DAY_MS;
  const zoneInForce = zoneAt({ zone, history }, now);
  const allowedAt = changedAt === null ? null : changedAt + interval;
  return {
    zone,
    zoneInForce,
    pending: zoneInForce !== zone,
    lockedUntil: allowedAt !== null && allowedAt > now ? allowedAt : null,
    nextAfterChange: now + interval,
  };
}

/** "29 December 2026", in the zone the user counts days in. */
export function zoneDayWords(at: number, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone,
  }).format(at);
}

function zoneParts(zone: string, at: number) {
  const [region, ...rest] = zone.split("/");
  const city = (rest.at(-1) ?? region ?? zone).replaceAll("_", " ");
  let offset = "";
  try {
    offset =
      new Intl.DateTimeFormat("en-GB", { timeZone: zone, timeZoneName: "shortOffset" })
        .formatToParts(at)
        .find((part) => part.type === "timeZoneName")?.value ?? "";
  } catch {
    offset = "";
  }
  return { city, region: rest.length > 0 ? (region ?? "") : "", offset };
}

/** A zone's city, region and offset from UTC at a moment, for a list row. */
export function zoneLabel(zone: string, at: number = Date.now()) {
  return zoneParts(zone, at);
}

/** A zone as the page shows it: "Lagos · GMT+1". */
export function zoneWords(zone: string, at: number = Date.now()): string {
  const { city, offset } = zoneParts(zone, at);
  return offset ? `${city} · ${offset}` : city;
}

/** Every zone the browser knows, for the picker. */
export function allTimeZones(): readonly string[] {
  return typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
}
