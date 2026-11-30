import { describe, expect, it } from "vitest";
import { createTrustedClock, type TrustedTimeFetch } from "./trusted-time";

/** A server one hour ahead, reached with a 100 ms request. */
function server(options: { date?: boolean; fail?: boolean } = {}) {
  let local = Date.parse("2026-05-01T12:00:00.000Z");
  const serverTime = local + 3_600_000;
  const fetchTime: TrustedTimeFetch = async () => {
    if (options.fail) throw new TypeError("network down");
    local += 100;
    return {
      headers: {
        get: (name) =>
          options.date === false || name.toLowerCase() !== "date"
            ? null
            : new Date(serverTime).toUTCString(),
      },
    };
  };
  return { fetchTime, now: () => local };
}

describe("the trusted clock", () => {
  it("takes the median of three probes and corrects now()", async () => {
    const { fetchTime, now } = server();
    const clock = createTrustedClock({ fetch: fetchTime, now, probes: 3 });

    await expect(clock.sync()).resolves.toBeGreaterThan(3_500_000);
    expect(clock.isSynced()).toBe(true);
    expect(Math.abs((clock.offset() ?? 0) - 3_600_000)).toBeLessThan(5_000);
    expect(Math.abs(clock.now() - (now() + 3_600_000))).toBeLessThan(5_000);
    expect(clock.lastSyncedAt()).toBe(now());
  });

  it("keeps the last good offset when a later sync fails", async () => {
    const first = server();
    let fail = false;
    const clock = createTrustedClock({
      fetch: async (...args) => {
        if (fail) throw new TypeError("offline");
        return first.fetchTime(...args);
      },
      now: first.now,
    });

    await clock.sync();
    const offsets = clock.offset();
    expect(offsets).not.toBeNull();

    fail = true;
    await expect(clock.sync()).resolves.toBeNull();
    expect(clock.offset()).toBe(offsets);

    fail = false;
    await clock.sync();
    expect(Math.abs((clock.offset() ?? 0) - (offsets ?? 0))).toBeLessThan(1_000);
  });

  it("returns null before a sync and without a Date header", async () => {
    const missing = createTrustedClock({ fetch: server().fetchTime, now: server().now });
    expect(missing.isSynced()).toBe(false);
    expect(missing.offset()).toBeNull();
    expect(missing.lastSyncedAt()).toBeNull();

    const noDate = server({ date: false });
    const clock = createTrustedClock({ fetch: noDate.fetchTime, now: noDate.now });
    await expect(clock.sync()).resolves.toBeNull();
    expect(clock.isSynced()).toBe(false);
    expect(clock.lastSyncedAt()).toBeNull();
  });

  it("keeps the last successful sync time when a later probe fails", async () => {
    const valid = server();
    let fail = false;
    const clock = createTrustedClock({
      fetch: async (...args) => {
        if (fail) return { headers: { get: () => null } };
        return valid.fetchTime(...args);
      },
      now: valid.now,
    });

    await clock.sync();
    const syncedAt = clock.lastSyncedAt();
    expect(syncedAt).toBe(valid.now());

    fail = true;
    await expect(clock.sync()).resolves.toBeNull();
    expect(clock.lastSyncedAt()).toBe(syncedAt);
  });

  it("asks Hosting for an uncached HEAD with a changing query", async () => {
    const calls: Array<{ url: string; init: unknown }> = [];
    const clock = createTrustedClock({
      url: () => "/?t=42",
      now: () => 1_000,
      probes: 1,
      fetch: async (url, init) => {
        calls.push({ url, init });
        return { headers: { get: () => new Date(2_000).toUTCString() } };
      },
    });
    await clock.sync();
    expect(calls).toEqual([{ url: "/?t=42", init: { method: "HEAD", cache: "no-store" } }]);
  });
});
