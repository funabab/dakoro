/**
 * The current time, as close to the server's as a static app can get
 * (PRD 10, TECH-STACK 8.1). The device clock is never trusted for stored
 * times: every Firestore write uses `serverTimestamp()` and the rules require
 * it to equal `request.time`. This clock only decides display times and when a
 * heartbeat is stale.
 *
 * Hosting puts a fresh `Date` on every response, cached or not. Three `HEAD`
 * requests with a changing query and `no-store` give three offsets; the median
 * discards an outlier. The offset is `server - midpoint` of each request, so
 * half the round trip cancels out. Precision is about a second, which is all
 * the product needs.
 */

export interface TrustedTimeResponse {
  readonly headers: { get(name: string): string | null };
}

export type TrustedTimeFetch = (
  url: string,
  init: { method: "HEAD"; cache: "no-store" },
) => Promise<TrustedTimeResponse>;

export interface TrustedClockOptions {
  /** Defaults to the global `fetch`, which tests replace. */
  fetch?: TrustedTimeFetch;
  /** Defaults to `Date.now`. */
  now?: () => number;
  /** The URL to probe. Defaults to the app root with a changing query. */
  url?: () => string;
  /** Probes per sync. Default 3. */
  probes?: number;
}

export interface TrustedClock {
  /**
   * Probe the server and keep the median offset. Resolves null on failure and
   * keeps the previous offset, so a later successful sync repairs it.
   */
  sync(): Promise<number | null>;
  /** Milliseconds since the epoch, corrected by the last successful sync. */
  now(): number;
  /** The last offset, or null before a successful sync. */
  offset(): number | null;
  isSynced(): boolean;
  /** When the last successful sync finished, by the local clock. */
  lastSyncedAt(): number | null;
}

const DEFAULT_PROBES = 3;

function defaultUrl(): string {
  const base =
    typeof location === "undefined"
      ? "http://localhost/"
      : `${location.origin}${location.pathname}`;
  const url = new URL(base);
  url.searchParams.set("t", String(Date.now()));
  return url.toString();
}

function defaultFetch(): TrustedTimeFetch | undefined {
  const candidate = (globalThis as { fetch?: unknown }).fetch;
  return typeof candidate === "function" ? (candidate as TrustedTimeFetch) : undefined;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle] ?? 0;
  const before = sorted[middle - 1] ?? 0;
  const after = sorted[middle] ?? 0;
  return (before + after) / 2;
}

export function createTrustedClock(options: TrustedClockOptions = {}): TrustedClock {
  const fetchTime = options.fetch ?? defaultFetch();
  const nowLocal = options.now ?? (() => Date.now());
  const url = options.url ?? defaultUrl;
  const probes = Math.max(1, Math.round(options.probes ?? DEFAULT_PROBES));

  let offset: number | null = null;
  let syncedAt: number | null = null;

  async function probe(): Promise<number> {
    if (!fetchTime) throw new Error("No fetch to read the server time.");
    const sentAt = nowLocal();
    const response = await fetchTime(url(), { method: "HEAD", cache: "no-store" });
    const receivedAt = nowLocal();
    const header = response.headers.get("date");
    const serverTime = header === null ? Number.NaN : Date.parse(header);
    if (!Number.isFinite(serverTime)) throw new Error("The response has no usable Date header.");
    return serverTime - (sentAt + receivedAt) / 2;
  }

  return {
    async sync() {
      if (!fetchTime) return null;
      try {
        const offsets: number[] = [];
        for (let index = 0; index < probes; index += 1) offsets.push(await probe());
        offset = median(offsets);
        // Only a complete, usable sync moves the "last synced" time; a probe
        // that failed on a missing header is not a sync.
        syncedAt = nowLocal();
        return offset;
      } catch {
        // Offline or an intermediate cache without a Date header. Keep the
        // last good offset; a later sync repairs it.
        return null;
      }
    },
    now() {
      return Math.round(nowLocal() + (offset ?? 0));
    },
    offset: () => offset,
    isSynced: () => offset !== null,
    lastSyncedAt: () => syncedAt,
  };
}
