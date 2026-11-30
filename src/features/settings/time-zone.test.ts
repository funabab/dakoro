import { describe, expect, it } from "vitest";
import { timeZoneView, zoneDayWords, zoneWords } from "./time-zone";

const DAY = 86_400_000;
const NOW = Date.parse("2026-11-30T11:00:00Z");

describe("the recorded time zone as Settings shows it (PRD 9.15)", () => {
  it("allows the first change of an account at once", () => {
    const view = timeZoneView({
      zone: "Africa/Lagos",
      history: [],
      changedAt: null,
      now: NOW,
      intervalDays: 30,
    });
    expect(view).toMatchObject({
      zone: "Africa/Lagos",
      zoneInForce: "Africa/Lagos",
      pending: false,
      lockedUntil: null,
    });
    expect(view.nextAfterChange).toBe(NOW + 30 * DAY);
  });

  it("says when the next change is allowed after one was made", () => {
    const changedAt = NOW - 10 * DAY;
    const view = timeZoneView({
      zone: "Europe/Berlin",
      history: [{ zone: "Africa/Lagos", until: NOW - 9.5 * DAY }],
      changedAt,
      now: NOW,
      intervalDays: 30,
    });
    expect(view.lockedUntil).toBe(changedAt + 30 * DAY);
    expect(view.pending).toBe(false);
    expect(zoneDayWords(view.lockedUntil as number, view.zoneInForce)).toBe("20 December 2026");
  });

  it("unlocks once the interval has passed", () => {
    const view = timeZoneView({
      zone: "Europe/Berlin",
      history: [{ zone: "Africa/Lagos", until: NOW - 30 * DAY }],
      changedAt: NOW - 30 * DAY - 1,
      now: NOW,
      intervalDays: 30,
    });
    expect(view.lockedUntil).toBeNull();
  });

  it("keeps the old zone in force until the day after a change", () => {
    const view = timeZoneView({
      zone: "Asia/Tokyo",
      // Changed a moment ago: Lagos applies until its midnight tonight.
      history: [{ zone: "Africa/Lagos", until: Date.parse("2026-11-30T23:00:00Z") }],
      changedAt: NOW - 1000,
      now: NOW,
      intervalDays: 30,
    });
    expect(view.zone).toBe("Asia/Tokyo");
    expect(view.zoneInForce).toBe("Africa/Lagos");
    expect(view.pending).toBe(true);
  });

  it("follows the developers' interval", () => {
    const view = timeZoneView({
      zone: "Europe/Berlin",
      history: [],
      changedAt: NOW - 2 * DAY,
      now: NOW,
      intervalDays: 1,
    });
    expect(view.lockedUntil).toBeNull();
    expect(view.nextAfterChange).toBe(NOW + DAY);
  });
});

describe("a zone in words", () => {
  it("names the city and its offset", () => {
    expect(zoneWords("Africa/Lagos", NOW)).toBe("Lagos · GMT+1");
    expect(zoneWords("America/Argentina/Buenos_Aires", NOW)).toBe("Buenos Aires · GMT-3");
  });

  it("follows daylight saving at the moment asked about", () => {
    expect(zoneWords("Europe/Berlin", Date.parse("2026-07-01T12:00:00Z"))).toBe("Berlin · GMT+2");
    expect(zoneWords("Europe/Berlin", NOW)).toBe("Berlin · GMT+1");
  });

  it("still names a zone with no region", () => {
    expect(zoneWords("UTC", NOW)).toMatch(/^UTC · /);
  });
});
