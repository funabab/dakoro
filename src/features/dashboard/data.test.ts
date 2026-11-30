import { describe, expect, it, vi } from "vitest";
import { createFakeProgressStore } from "#test/progress-fakes";
import { makeSession } from "#test/progress-fixtures";
import { createFakeRoutineApi } from "#test/routines-fakes";
import { createProgressApi } from "~/lib/progress";
import { ALL_DAYS, type Schedule } from "~/lib/routines/schedule";
import type { EarnedAward } from "../awards/AwardBadge";
import {
  ACTIVITY_LIMIT,
  AGAIN_LIMIT,
  CHECK_IN_DAYS,
  type DashboardSources,
  loadDashboard,
  occurrenceRow,
  recentSessions,
} from "./data";

const MINUTE = 60_000;
const DAY = 86_400_000;
const at = (iso: string) => Date.parse(iso);
/** Monday 30 November 2026, 12:00 in Lagos (UTC+1, no daylight saving). */
const NOW = at("2026-11-30T11:00:00Z");
const ZONE = "Africa/Lagos";

const daily: Schedule = {
  start: "2026-11-30",
  time: "19:00",
  unit: "day",
  every: 1,
  days: ALL_DAYS,
  monthBy: "date",
  end: { kind: "never" },
};

async function sources(now = NOW) {
  let clock = now;
  const store = createFakeProgressStore({ timeZone: ZONE });
  store.setNow(clock);
  const routines = createFakeRoutineApi({ now: () => clock, timeZone: ZONE });
  const unseen = vi.fn<(uid: string) => Promise<EarnedAward[]>>(async () => []);
  const built: DashboardSources = {
    progress: createProgressApi({ store, now: () => clock }),
    routines,
    awards: { unseen },
    now: () => clock,
    timeZone: ZONE,
    joinWindowMinutes: 10,
  };
  return {
    sources: built,
    store,
    routines,
    unseen,
    setNow(next: number) {
      clock = next;
      store.setNow(next);
    },
  };
}

describe("Again: the sessions completed recently (PRD 9.4)", () => {
  it("offers completed sessions only, newest first, with their own setup", () => {
    const sessions = [
      makeSession(NOW - 3 * DAY, {
        id: "a",
        goal: "Read one chapter",
        place: "offline",
        mode: null,
      }),
      makeSession(NOW - 2 * DAY, { id: "b", goal: "Clear my inbox", durationMinutes: 45 }),
      makeSession(NOW - DAY, { id: "c", goal: "Not finished", outcome: "not-completed" }),
      makeSession(NOW - DAY, { id: "d", goal: "Crashed", outcome: "interrupted" }),
    ];
    expect(recentSessions(sessions)).toEqual([
      { id: "b", goal: "Clear my inbox", where: "device", minutes: 45, mode: "focused" },
      { id: "a", goal: "Read one chapter", where: "offline", minutes: 25, mode: undefined },
    ]);
  });

  it("offers a goal done several times once, with its newest setup", () => {
    const sessions = [
      makeSession(NOW - 2 * DAY, { id: "old", goal: "Practise guitar", durationMinutes: 15 }),
      makeSession(NOW - DAY, { id: "new", goal: "  practise GUITAR ", durationMinutes: 30 }),
    ];
    expect(recentSessions(sessions)).toEqual([
      { id: "new", goal: "practise GUITAR", where: "device", minutes: 30, mode: "focused" },
    ]);
  });

  it("stops at the limit and skips records without a goal", () => {
    const sessions = Array.from({ length: 9 }, (_, index) =>
      makeSession(NOW - index * DAY, { id: `s${index}`, goal: `Goal ${index}` }),
    );
    sessions.push(makeSession(NOW, { id: "blank", goal: "   " }));
    const recent = recentSessions(sessions);
    expect(recent).toHaveLength(AGAIN_LIMIT);
    expect(recent.map((session) => session.id)).toEqual(["s0", "s1", "s2", "s3"]);
  });
});

describe("an upcoming occurrence's row (PRD 9.11)", () => {
  const occurrence = {
    id: "reading_1",
    routineId: "reading",
    name: "Evening reading",
    goal: "Read one chapter",
    where: "offline" as const,
    mode: null,
    minutes: 25,
    keyNames: [],
    start: at("2026-11-30T18:00:00Z"),
    end: at("2026-11-30T18:25:00Z"),
    joinUntil: at("2026-11-30T18:10:00Z"),
    state: "upcoming" as const,
  };

  it("says the times in the recorded zone, whatever zone the device is in", () => {
    expect(occurrenceRow(occurrence, NOW, ZONE)).toMatchObject({
      id: "reading_1",
      name: "Evening reading",
      day: "2026-11-30",
      start: "19:00",
      end: "19:25",
      setup: "Offline",
      due: false,
      closesIn: undefined,
    });
  });

  it("is due from its start until the join window closes, with the minutes left", () => {
    const start = occurrence.start;
    expect(occurrenceRow(occurrence, start - 1, ZONE).due).toBe(false);
    expect(occurrenceRow(occurrence, start, ZONE)).toMatchObject({ due: true, closesIn: 10 });
    expect(occurrenceRow(occurrence, start + 9.5 * MINUTE, ZONE)).toMatchObject({
      due: true,
      closesIn: 1,
    });
    expect(occurrenceRow(occurrence, start + 10 * MINUTE, ZONE).due).toBe(false);
  });

  it("names the mode for an on-screen routine", () => {
    const row = occurrenceRow({ ...occurrence, where: "on-screen", mode: "locked-in" }, NOW, ZONE);
    expect(row.setup).toBe("Locked in · This device");
  });
});

describe("the dashboard's read (PRD 9.3)", () => {
  it("is honest about an account with nothing yet", async () => {
    const { sources: empty } = await sources();
    await expect(loadDashboard("uid-1", empty)).resolves.toEqual({
      today: "2026-11-30",
      recent: [],
      upcoming: [],
      activity: [],
      checkIns: { checkIns: Array(CHECK_IN_DAYS).fill(0), streak: 0, doneToday: false },
      awards: [],
    });
  });

  it("fills Again, the graph, the streak and the activity rows from finished sessions", async () => {
    const { sources: built, store } = await sources();
    const yesterday = makeSession(NOW - DAY, { id: "y", goal: "Thesis chapter 3" });
    const today = makeSession(NOW - 60 * MINUTE, { id: "t", goal: "Clear my inbox" });
    store.seedSession(yesterday);
    store.seedSession(today);
    await built.progress.readSessions();
    const api = createProgressApi({ store, now: () => NOW });
    await api.recordSessionActivity("y");
    await api.recordSessionActivity("t");

    const snapshot = await loadDashboard("uid-1", built);
    expect(snapshot.recent.map((session) => session.goal)).toEqual([
      "Clear my inbox",
      "Thesis chapter 3",
    ]);
    expect(snapshot.checkIns.checkIns).toHaveLength(CHECK_IN_DAYS);
    expect(snapshot.checkIns.checkIns.slice(-2)).toEqual([1, 1]);
    expect(snapshot.checkIns).toMatchObject({ streak: 2, doneToday: true });
    // The rows use the Activity page's own words, with the goal named.
    expect(snapshot.activity.map((row) => row.title).sort()).toEqual([
      "Completed “Clear my inbox”",
      "Completed “Thesis chapter 3”",
    ]);
    expect(snapshot.activity.every((row) => row.kind === "session-completed")).toBe(true);
  });

  it("shows only the newest activity entries", async () => {
    const { sources: built, store } = await sources();
    for (let index = 0; index < ACTIVITY_LIMIT + 3; index += 1) {
      store.seedActivity({
        id: `created-${index}`,
        kind: "routine-created",
        at: NOW - index * MINUTE,
        routineId: `r${index}`,
        routineName: `Routine ${index}`,
        occurrenceId: null,
        occurrenceAt: null,
      });
    }
    const snapshot = await loadDashboard("uid-1", built);
    expect(snapshot.activity).toHaveLength(ACTIVITY_LIMIT);
    expect(snapshot.activity[0]?.when).toBe("12:00");
  });

  it("lists upcoming occurrences from now, an occurrence in its join window included", async () => {
    const { sources: built, routines, setNow } = await sources();
    await routines.saveRoutine({
      name: "Evening reading",
      goal: "Read one chapter",
      where: "offline",
      mode: null,
      minutes: 25,
      keyNames: [],
      schedule: daily,
    });

    const before = await loadDashboard("uid-1", built);
    expect(before.upcoming[0]).toMatchObject({
      name: "Evening reading",
      day: "2026-11-30",
      start: "19:00",
      due: false,
    });
    // Four weeks of the strip, one occurrence a day.
    expect(before.upcoming.length).toBeGreaterThanOrEqual(28);

    // Five minutes after tonight's start, it is due and can be joined.
    setNow(at("2026-11-30T18:05:00Z"));
    const during = await loadDashboard("uid-1", built);
    expect(during.upcoming[0]).toMatchObject({ day: "2026-11-30", due: true, closesIn: 5 });

    // Once the window has closed it is gone until tomorrow's.
    setNow(at("2026-11-30T18:11:00Z"));
    const after = await loadDashboard("uid-1", built);
    expect(after.upcoming[0]).toMatchObject({ day: "2026-12-01", due: false });
  });

  it("asks the award engine for the unseen awards of this account", async () => {
    const { sources: built, unseen } = await sources();
    unseen.mockResolvedValueOnce([
      { id: "first-anchor", title: "First Anchor", tier: "one-off", detail: "Your first session" },
    ]);
    const snapshot = await loadDashboard("uid-7", built);
    expect(unseen).toHaveBeenCalledWith("uid-7");
    expect(snapshot.awards.map((award) => award.id)).toEqual(["first-anchor"]);
  });

  it("fails as a whole when a source fails, so nothing half-true is shown", async () => {
    const { sources: built } = await sources();
    const broken: DashboardSources = {
      ...built,
      routines: { upcoming: async () => Promise.reject(new Error("offline")) },
    };
    await expect(loadDashboard("uid-1", broken)).rejects.toThrow("offline");
  });
});
