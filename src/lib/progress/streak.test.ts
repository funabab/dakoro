import { describe, expect, it } from "vitest";
import { makeSession, sessionAt } from "#test/progress-fixtures";
import { isoDay } from "./dates";
import {
  checkInSeries,
  checkInSummary,
  completedWeekends,
  countCompletedDays,
  currentStreak,
  doneToday,
  longestStreak,
  totalCheckInDays,
} from "./streak";
import type { ProgressSession } from "./types";

const ZONE = "America/New_York";

function sessionsOn(days: readonly string[]): ProgressSession[] {
  return days.map((day) => sessionAt(day, 25, { place: "offline", mode: null }));
}

describe("the daily check-in graph (PRD 9.13)", () => {
  it("counts completed sessions per day and ignores every other outcome", () => {
    const sessions = [
      sessionAt("2026-11-20"),
      sessionAt("2026-11-20"),
      sessionAt("2026-11-21", 25, { outcome: "not-completed", verdict: "not-done" }),
    ];
    const counts = countCompletedDays(sessions, ZONE);
    expect(counts.get("2026-11-20")).toBe(2);
    expect(counts.get("2026-11-21")).toBeUndefined();
  });

  it("never lights a day for skipped, unfinished, interrupted or technical sessions", () => {
    const outcomes = ["not-completed", "interrupted", "technical-issue"] as const;
    const sessions = outcomes.map((outcome, index) =>
      sessionAt(`2026-11-2${index + 1}`, 25, { outcome }),
    );
    expect(countCompletedDays(sessions, ZONE).size).toBe(0);
  });

  it("keeps today from breaking a streak before it ends", () => {
    const counts = countCompletedDays(sessionsOn(["2026-11-26", "2026-11-27"]), ZONE);
    // Today the 28th has no session yet; yesterday's run is still current.
    expect(currentStreak(counts, "2026-11-28")).toBe(2);
    expect(doneToday(counts, "2026-11-28")).toBe(false);
    // Once yesterday is empty too, the run is over.
    expect(currentStreak(counts, "2026-11-29")).toBe(0);
  });

  it("counts today when it has one and walks back through the gap-free run", () => {
    const counts = countCompletedDays(
      sessionsOn(["2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28"]),
      ZONE,
    );
    expect(currentStreak(counts, "2026-11-28")).toBe(4);
  });

  it("keeps the longest run even after the streak breaks", () => {
    const counts = countCompletedDays(
      sessionsOn([
        "2026-10-01",
        "2026-10-02",
        "2026-10-03",
        "2026-10-04",
        "2026-11-01",
        "2026-11-02",
      ]),
      ZONE,
    );
    expect(longestStreak(counts)).toBe(4);
    expect(currentStreak(counts, "2026-11-28")).toBe(0);
    expect(totalCheckInDays(counts)).toBe(6);
  });

  it("counts a weekend only when both days have a completed session", () => {
    const saturdayAndSunday = countCompletedDays(sessionsOn(["2026-11-21", "2026-11-22"]), ZONE);
    expect(completedWeekends(saturdayAndSunday)).toBe(1);

    const sundayOnly = countCompletedDays(sessionsOn(["2026-11-22"]), ZONE);
    expect(completedWeekends(sundayOnly)).toBe(0);

    const oneDayApart = countCompletedDays(sessionsOn(["2026-11-21", "2026-11-23"]), ZONE);
    expect(completedWeekends(oneDayApart)).toBe(0);
  });

  it("lays out the series oldest first and ending today", () => {
    const counts = countCompletedDays(sessionsOn(["2026-11-27", "2026-11-28"]), ZONE);
    expect(checkInSeries(counts, "2026-11-28", 3)).toEqual([
      { day: "2026-11-26", count: 0 },
      { day: "2026-11-27", count: 1 },
      { day: "2026-11-28", count: 1 },
    ]);
  });

  it("puts a session on the local day of its end, across DST and midnight", () => {
    // 2026-03-08 in New York is a 23-hour day. A session at 23:30 local
    // (03:30 UTC on the 9th) belongs to the 8th.
    const dstNight = makeSession(Date.UTC(2026, 2, 8, 19, 0), {
      endedAt: Date.UTC(2026, 2, 9, 3, 30),
    });
    const counts = countCompletedDays([dstNight], ZONE);
    expect([...counts.keys()]).toEqual(["2026-03-08"]);
    expect(counts.get("2026-03-08")).toBe(1);
  });

  it("uses the recorded zone at the day boundary", () => {
    const session = sessionAt("2026-11-29");
    expect(isoDayOf(session, "Asia/Tokyo")).toBe("2026-11-29");
    expect(isoDayOf(session, "America/Los_Angeles")).toBe("2026-11-29");
    const late = makeSession(Date.UTC(2026, 10, 29, 23, 30));
    expect(isoDayOf(late, "UTC")).toBe("2026-11-29");
    expect(isoDayOf(late, "Asia/Tokyo")).toBe("2026-11-30");
  });

  it("summarises a range with the current and longest streak", () => {
    const summary = checkInSummary(sessionsOn(["2026-11-27", "2026-11-28"]), ZONE, "2026-11-28", 7);
    expect(summary.today).toBe("2026-11-28");
    expect(summary.doneToday).toBe(true);
    expect(summary.streak).toBe(2);
    expect(summary.days).toHaveLength(7);
  });
});

function isoDayOf(session: ProgressSession, zone: string): string {
  return isoDay(session.endedAt, zone);
}
