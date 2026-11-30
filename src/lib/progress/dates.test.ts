import { describe, expect, it } from "vitest";
import {
  addDays,
  dayRange,
  daysBetween,
  hourOfDay,
  isIsoDay,
  isoDay,
  minutesOfDay,
  resolveTimeZone,
  startOfNextDay,
  todayIn,
  weekdayOf,
  zoneAt,
  zoneHistoryFrom,
} from "./dates";

describe("calendar days in the recorded zone", () => {
  it("uses the zone's day, not the device's", () => {
    // 04:30 UTC is still 23:30 on 7 March in New York.
    const late = Date.UTC(2026, 2, 8, 4, 30);
    expect(isoDay(late, "America/New_York")).toBe("2026-03-07");
    expect(isoDay(late, "UTC")).toBe("2026-03-08");
    expect(isoDay(late, "Asia/Tokyo")).toBe("2026-03-08");
  });

  it("names today as the app sees it", () => {
    const now = Date.UTC(2026, 10, 29, 23, 30);
    expect(todayIn(now, "Europe/London")).toBe("2026-11-29");
    expect(todayIn(now, "Asia/Tokyo")).toBe("2026-11-30");
  });

  it("keeps one calendar day across a DST change", () => {
    // Spring forward in New York: 2026-03-08 has 23 hours; the day after
    // starts at 05:00 UTC instead of 05:00 UTC, but the date keys stay one
    // apart.
    expect(addDays("2026-03-08", 1)).toBe("2026-03-09");
    expect(daysBetween("2026-03-07", "2026-03-09")).toBe(2);
    expect(isoDay(Date.UTC(2026, 2, 8, 12, 0), "America/New_York")).toBe("2026-03-08");
    // Fall back: 25 hours, still one day.
    expect(addDays("2026-11-01", -1)).toBe("2026-10-31");
    expect(isoDay(Date.UTC(2026, 10, 1, 12, 0), "America/New_York")).toBe("2026-11-01");
  });

  it("reads the time of day in the zone", () => {
    const time = Date.UTC(2026, 10, 20, 23, 30);
    expect(hourOfDay(time, "America/New_York")).toBe(18);
    expect(minutesOfDay(time, "America/New_York")).toBe(18 * 60 + 30);
    expect(minutesOfDay(time, "Asia/Tokyo")).toBe(8 * 60 + 30);
  });

  it("falls back to UTC for a missing or unknown zone", () => {
    expect(resolveTimeZone(undefined)).toBe("UTC");
    expect(resolveTimeZone("")).toBe("UTC");
    expect(resolveTimeZone("Not/AZone")).toBe("UTC");
    expect(resolveTimeZone("Europe/London")).toBe("Europe/London");
  });

  it("builds ranges, weekdays and validates keys", () => {
    expect(dayRange("2026-11-03", 3)).toEqual(["2026-11-01", "2026-11-02", "2026-11-03"]);
    expect(dayRange("2026-11-03", 0)).toEqual([]);
    expect(weekdayOf("2026-11-29")).toBe(0);
    expect(weekdayOf("2026-11-28")).toBe(6);
    expect(isIsoDay("2026-11-29")).toBe(true);
    expect(isIsoDay("2026-02-31")).toBe(false);
    expect(isIsoDay("29-11-2026")).toBe(false);
  });
});

describe("a time zone change (PRD 9.15)", () => {
  // Lagos (UTC+1) until its midnight on 30 November, then Tokyo (UTC+9).
  const until = startOfNextDay(Date.parse("2026-11-30T11:00:00Z"), "Africa/Lagos");
  const zones = { zone: "Asia/Tokyo", history: [{ zone: "Africa/Lagos", until }] };

  it("applies from the next day: today finishes in the old zone", () => {
    expect(until).toBe(Date.parse("2026-11-30T23:00:00Z"));
    // 22:30 UTC is 23:30 in Lagos, still the 30th; in Tokyo it is already the 1st.
    const late = Date.parse("2026-11-30T22:30:00Z");
    expect(zoneAt(zones, late)).toBe("Africa/Lagos");
    expect(isoDay(late, zones)).toBe("2026-11-30");
    expect(isoDay(late, "Asia/Tokyo")).toBe("2026-12-01");
  });

  it("counts from the new zone once the old day has ended", () => {
    expect(zoneAt(zones, until)).toBe("Asia/Tokyo");
    expect(isoDay(until, zones)).toBe("2026-12-01");
    expect(hourOfDay(until, zones)).toBe(8);
  });

  it("never recalculates a past day", () => {
    // 23:30 in Lagos on the 20th was the 20th then, and stays the 20th.
    const past = Date.parse("2026-11-20T22:30:00Z");
    expect(isoDay(past, zones)).toBe("2026-11-20");
    expect(isoDay(past, "Asia/Tokyo")).toBe("2026-11-21");
  });

  it("walks several changes in order", () => {
    const twice = {
      zone: "America/New_York",
      history: [
        { zone: "Africa/Lagos", until },
        { zone: "Asia/Tokyo", until: until + 40 * 86_400_000 },
      ],
    };
    expect(zoneAt(twice, until - 1)).toBe("Africa/Lagos");
    expect(zoneAt(twice, until + 86_400_000)).toBe("Asia/Tokyo");
    expect(zoneAt(twice, until + 41 * 86_400_000)).toBe("America/New_York");
  });

  it("ends the old zone's day at its own midnight, across a daylight saving change", () => {
    // Berlin leaves summer time on 25 October 2026: that day has 25 hours.
    const morning = Date.parse("2026-10-25T08:00:00Z");
    expect(startOfNextDay(morning, "Europe/Berlin")).toBe(Date.parse("2026-10-25T23:00:00Z"));
  });

  it("reads a stored history leniently and in order", () => {
    expect(
      zoneHistoryFrom([
        { zone: "Asia/Tokyo", until: 200 },
        { zone: "Africa/Lagos", until: 100 },
        { zone: "Not/AZone", until: 50 },
        { zone: "Europe/Berlin" },
        "junk",
      ]),
    ).toEqual([
      { zone: "Africa/Lagos", until: 100 },
      { zone: "Asia/Tokyo", until: 200 },
    ]);
    expect(zoneHistoryFrom(undefined)).toEqual([]);
  });
});
