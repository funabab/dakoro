import { describe, expect, it } from "vitest";
import { at, makeEntry, makeSession, sessionAt } from "#test/progress-fixtures";
import { addDays } from "./dates";
import {
  type AwardInput,
  computeAwards,
  longestRoutineRun,
  maxConcurrentRoutines,
  pendingAwardChanges,
  planAwardChanges,
} from "./evaluate";
import { sessionLengthMinutes } from "./session";
import type { AwardRecord, ProgressProfile, ProgressSession } from "./types";

const PROFILE: ProgressProfile = {
  timeZone: "UTC",
  personalizedBuddy: false,
  signedInWithGoogle: false,
};

const BASE: AwardInput = {
  sessions: [],
  activity: [],
  routines: [],
  profile: PROFILE,
  minSessionMinutes: 10,
};

function evaluate(overrides: Partial<AwardInput> = {}) {
  const values = computeAwards({ ...BASE, ...overrides });
  const map = new Map(values.map((value) => [value.id, value]));
  return (id: string) => {
    const value = map.get(id);
    if (!value) throw new Error(`No award ${id}`);
    return value;
  };
}

/** Completed sessions on consecutive UTC days at 09:00, 25 minutes each. */
function completed(count: number, overrides: Partial<ProgressSession> = {}): ProgressSession[] {
  return Array.from({ length: count }, (_, index) =>
    sessionAt(addDays("2026-01-01", index), 25, overrides),
  );
}

function sameDay(count: number): ProgressSession[] {
  return Array.from({ length: count }, (_, index) =>
    makeSession(at(2026, 11, 20, 9 + index), { durationMinutes: 25 }),
  );
}

function routineEntry(
  index: number,
  kind: "session-completed" | "routine-skipped" | "routine-missed" | "session-interrupted",
  routineId = "routine-1",
) {
  return makeEntry({
    kind,
    at: at(2026, 11, 1, 7, 0) + index * 86_400_000,
    minutes: kind === "session-completed" ? 25 : undefined,
    routineId,
    routineOccurrenceId: `occ-${index}`,
  });
}

describe("the rules for every achievement (PRD B.1)", () => {
  it("counts only completed sessions, and only from 10 minutes", () => {
    expect(evaluate({ sessions: completed(1) })("first-anchor").earned).toBe(true);
    expect(evaluate({ sessions: [sessionAt("2026-11-20", 9)] })("first-anchor").earned).toBe(false);
    for (const outcome of ["not-completed", "interrupted", "technical-issue"] as const) {
      expect(
        evaluate({ sessions: [sessionAt("2026-11-20", 25, { outcome })] })("first-anchor").earned,
      ).toBe(false);
    }
  });

  it("counts a completed session at exactly 10 minutes", () => {
    expect(evaluate({ sessions: [sessionAt("2026-11-20", 10)] })("anchored").progress).toBe(1);
  });

  it("uses the time a session actually ran, not the time it was set for", () => {
    const earlyEnd = makeSession(at(2026, 11, 20, 9, 0), {
      durationMinutes: 60,
      workedMinutes: 12,
      endedAt: at(2026, 11, 20, 9, 12),
    });
    expect(sessionLengthMinutes(earlyEnd)).toBe(12);
    expect(evaluate({ sessions: [earlyEnd] })("long-haul").earned).toBe(false);
  });

  it("does not let an interrupted session take back a day's check-in", () => {
    const day = "2026-11-20";
    const sessions = [
      sessionAt(day, 25),
      sessionAt(day, 25, { outcome: "interrupted" }),
      sessionAt(day, 25, { outcome: "technical-issue" }),
    ];
    const progress = evaluate({ sessions });
    expect(progress("show-up").progress).toBe(1);
    expect(progress("double-shift").progress).toBe(1);
  });

  it("counts only off-task nudges for Unbroken and Back on Track", () => {
    const idleOnly = sessionAt("2026-11-20", 30, { idleNudges: 4, offTaskNudges: 0 });
    expect(evaluate({ sessions: [idleOnly] })("unbroken").earned).toBe(true);
    expect(evaluate({ sessions: [idleOnly] })("back-on-track").earned).toBe(false);
    expect(evaluate({ sessions: [idleOnly] })("back-on-track").progress).toBe(0);

    const offTask = sessionAt("2026-11-20", 30, { offTaskNudges: 1 });
    expect(evaluate({ sessions: [offTask] })("unbroken").earned).toBe(false);
    expect(evaluate({ sessions: [offTask] })("back-on-track").progress).toBe(1);
  });

  it("counts a user-confirmed completion for the other awards", () => {
    const confirmed = sessionAt("2026-11-20", 25, {
      verdict: "unclear",
      completionSource: "user",
    });
    const progress = evaluate({ sessions: [confirmed] });
    expect(progress("first-anchor").earned).toBe(true);
    expect(progress("anchored").progress).toBe(1);
    expect(progress("buddy-noticed").progress).toBe(0);
  });

  it("counts Buddy Noticed only for the judge's own done, never a user confirmation", () => {
    const noticed = Array.from({ length: 10 }, (_, index) =>
      sessionAt(addDays("2026-01-01", index), 25, {
        verdict: "done",
        completionSource: "buddy",
      }),
    );
    expect(evaluate({ sessions: noticed })("buddy-noticed").tier).toBe("bronze");

    const confirmed = noticed.map((session) => ({ ...session, completionSource: "user" as const }));
    expect(evaluate({ sessions: confirmed })("buddy-noticed").progress).toBe(0);
  });

  it("counts Buddy Noticed when the judge said done after an early end", () => {
    const early = makeSession(at(2026, 11, 20, 9, 0), {
      durationMinutes: 60,
      workedMinutes: 15,
      endedAt: at(2026, 11, 20, 9, 15),
      verdict: "done",
      completionSource: "buddy",
    });
    expect(evaluate({ sessions: [early] })("buddy-noticed").progress).toBe(1);
  });

  it("keeps Meet Buddy outside the completion and length rules", () => {
    expect(
      evaluate({ profile: { ...PROFILE, personalizedBuddy: true } })("meet-buddy").earned,
    ).toBe(true);
    expect(
      evaluate({ sessions: [sessionAt("2026-11-20", 1, { outcome: "technical-issue" })] })(
        "meet-buddy",
      ).earned,
    ).toBe(true);
    expect(evaluate()("meet-buddy").earned).toBe(false);
  });

  it("keeps old awards when a routine is deleted, but stops counting it", () => {
    const routines = [
      { id: "r1", createdAt: at(2026, 1, 1), deletedAt: at(2026, 2, 1) },
      { id: "r2", createdAt: at(2026, 3, 1), deletedAt: null },
    ];
    const progress = evaluate({ routines });
    expect(progress("routine-builder").progress).toBe(1);
    expect(progress("routine-builder").tier).toBeNull();
    // Creature of Habit was earned by creating one and is never taken away:
    // the record remains, so the computed value stays earned.
    expect(progress("creature-of-habit").earned).toBe(true);

    const stored: AwardRecord[] = [
      {
        id: "routine-builder",
        tier: "gold",
        progress: 5,
        earnedAt: at(2026, 2, 1),
        seenAt: null,
      },
    ];
    const changes = planAwardChanges(computeAwards({ ...BASE, routines }), stored);
    const builder = changes.find((change) => change.award.id === "routine-builder");
    expect(builder?.tier).toBe("gold");
    expect(builder?.change).toBeNull();
  });

  it("never plans a lower tier or a lower progress value", () => {
    const computed = computeAwards({
      ...BASE,
      sessions: completed(6),
    });
    const stored: AwardRecord[] = [
      { id: "anchored", tier: "diamond", progress: 500, earnedAt: 1, seenAt: 1 },
    ];
    const changes = planAwardChanges(computed, stored);
    const anchored = changes.find((change) => change.award.id === "anchored");
    expect(anchored?.change).toBeNull();
    expect(anchored?.tier).toBe("diamond");
    expect(anchored?.progress).toBe(500);
  });
});

describe("Getting started awards (PRD B.2)", () => {
  it("First Anchor: one completed session", () => {
    expect(evaluate({ sessions: completed(1) })("first-anchor").earned).toBe(true);
    expect(evaluate()("first-anchor").earned).toBe(false);
  });

  it("Game Plan: a completed session with a plan", () => {
    expect(
      evaluate({ sessions: [sessionAt("2026-11-20", 25, { planGiven: true })] })("game-plan")
        .earned,
    ).toBe(true);
    expect(evaluate({ sessions: completed(1) })("game-plan").earned).toBe(false);
  });

  it("Screen Time, Well Spent: a completed on-screen session", () => {
    expect(evaluate({ sessions: completed(1) })("screen-time").earned).toBe(true);
    expect(
      evaluate({ sessions: completed(1, { place: "offline", mode: null }) })("screen-time").earned,
    ).toBe(false);
  });

  it("Off the Grid: a completed offline session", () => {
    expect(
      evaluate({ sessions: completed(1, { place: "offline", mode: null }) })("off-the-grid").earned,
    ).toBe(true);
    expect(evaluate({ sessions: completed(1) })("off-the-grid").earned).toBe(false);
  });

  it("Creature of Habit: creating a routine, even if it was later deleted", () => {
    expect(
      evaluate({ activity: [makeEntry({ kind: "routine-created", routineId: "r1" })] })(
        "creature-of-habit",
      ).earned,
    ).toBe(true);
    expect(
      evaluate({ routines: [{ id: "r1", createdAt: 1, deletedAt: 2 }] })("creature-of-habit")
        .earned,
    ).toBe(true);
    expect(evaluate()("creature-of-habit").earned).toBe(false);
  });

  it("Safe Harbour: signed in with Google", () => {
    expect(
      evaluate({ profile: { ...PROFILE, signedInWithGoogle: true } })("safe-harbour").earned,
    ).toBe(true);
    expect(evaluate()("safe-harbour").earned).toBe(false);
  });

  it("Try Them All: every mode, with countable progress while locked", () => {
    const relaxed = completed(1, { mode: "relaxed" })[0] as ProgressSession;
    const focused = completed(1, { mode: "focused" })[0] as ProgressSession;
    const locked = completed(1, { mode: "locked-in" })[0] as ProgressSession;

    const two = evaluate({ sessions: [relaxed, focused] })("try-them-all");
    expect(two).toMatchObject({ progress: 2, earned: false, tier: null });

    const three = evaluate({ sessions: [relaxed, focused, locked] })("try-them-all");
    expect(three).toMatchObject({ progress: 3, earned: true });
  });
});

describe("Sessions completed awards (PRD B.3)", () => {
  it.each([
    [5, "bronze"],
    [25, "silver"],
    [100, "gold"],
    [500, "diamond"],
  ] as const)("Anchored at %i sessions is %s", (count, tier) => {
    expect(evaluate({ sessions: completed(count) })("anchored").tier).toBe(tier);
    expect(evaluate({ sessions: completed(count - 1) })("anchored").tier).not.toBe(tier);
  });

  it.each([
    [5, "bronze"],
    [25, "silver"],
    [100, "gold"],
    [500, "diamond"],
  ] as const)("Deep Water at %i hours is %s", (hours, tier) => {
    const sessions = completed(hours, { durationMinutes: 60 });
    expect(evaluate({ sessions })("deep-water").tier).toBe(tier);
  });

  it("Deep Water counts whole hours", () => {
    const progress = evaluate({ sessions: completed(5, { durationMinutes: 60 }) })("deep-water");
    expect(progress.progress).toBe(5);
    expect(progress.tier).toBe("bronze");
  });

  it.each([
    [10, "bronze"],
    [50, "silver"],
    [200, "gold"],
    [500, "diamond"],
  ] as const)("Buddy Noticed at %i is %s", (count, tier) => {
    const sessions = Array.from({ length: count }, (_, index) =>
      sessionAt(addDays("2026-01-01", index), 25, {
        verdict: "done",
        completionSource: "buddy",
      }),
    );
    expect(evaluate({ sessions })("buddy-noticed").tier).toBe(tier);
  });

  it.each([
    [2, "bronze"],
    [3, "silver"],
    [4, "gold"],
    [5, "diamond"],
  ] as const)("Double Shift at %i sessions in a day is %s", (count, tier) => {
    expect(evaluate({ sessions: sameDay(count) })("double-shift").tier).toBe(tier);
  });

  it("Double Shift uses the recorded zone's day", () => {
    // 14:00 and 16:00 UTC are both 20 November UTC. In Tokyo they are 23:00
    // on the 20th and 01:00 on the 21st, so they are two different days.
    const sessions = [
      makeSession(Date.UTC(2026, 10, 20, 14, 0)),
      makeSession(Date.UTC(2026, 10, 20, 16, 0)),
    ];
    expect(evaluate({ sessions })("double-shift").tier).toBe("bronze");
    expect(
      evaluate({ sessions, profile: { ...PROFILE, timeZone: "Asia/Tokyo" } })("double-shift").tier,
    ).toBeNull();
  });
});

describe("Streak awards (PRD B.4)", () => {
  it.each([
    [3, "bronze"],
    [7, "silver"],
    [30, "gold"],
    [100, "diamond"],
  ] as const)("On a Roll at %i consecutive days is %s", (days, tier) => {
    expect(evaluate({ sessions: completed(days) })("on-a-roll").tier).toBe(tier);
  });

  it("On a Roll uses the longest run ever, not the current one", () => {
    const first = completed(7);
    const later = laterDays(1, "2026-06-01");
    expect(evaluate({ sessions: [...first, ...later] })("on-a-roll").tier).toBe("silver");
  });

  it.each([
    [10, "bronze"],
    [50, "silver"],
    [150, "gold"],
    [365, "diamond"],
  ] as const)("Show Up at %i check-in days is %s", (days, tier) => {
    // Every other day, so the streak never reaches the On a Roll tiers on
    // its own; Show Up counts the days even when they are not in a row.
    const sessions = Array.from({ length: days }, (_, index) =>
      sessionAt(addDays("2026-01-01", index * 2), 25),
    );
    expect(evaluate({ sessions })("show-up").tier).toBe(tier);
  });

  it.each([
    [1, "bronze"],
    [4, "silver"],
    [12, "gold"],
    [26, "diamond"],
  ] as const)("Weekend Warrior at %i weekends is %s", (count, tier) => {
    const sessions = Array.from({ length: count }, (_, index) => {
      const saturday = addDays("2026-01-03", index * 7);
      return [sessionAt(saturday, 25), sessionAt(addDays(saturday, 1), 25)];
    }).flat();
    expect(evaluate({ sessions })("weekend-warrior").tier).toBe(tier);
  });
});

describe("Routine awards (PRD B.5)", () => {
  it.each([
    [5, "bronze"],
    [25, "silver"],
    [100, "gold"],
    [250, "diamond"],
  ] as const)("Right on Time at %i joined sessions is %s", (count, tier) => {
    const sessions = Array.from({ length: count }, (_, index) =>
      sessionAt(addDays("2026-01-01", index), 25, { routineOccurrenceId: `occ-${index}` }),
    );
    expect(evaluate({ sessions })("right-on-time").tier).toBe(tier);
  });

  it.each([
    [5, "bronze"],
    [10, "silver"],
    [25, "gold"],
    [50, "diamond"],
  ] as const)("Never Miss at %i in a row is %s", (count, tier) => {
    const activity = Array.from({ length: count }, (_, index) =>
      routineEntry(index, "session-completed"),
    );
    expect(evaluate({ activity })("never-miss").tier).toBe(tier);
  });

  it("Never Miss ignores skips but a miss starts the run again", () => {
    const activity = [
      routineEntry(0, "session-completed"),
      routineEntry(1, "routine-skipped"),
      routineEntry(2, "session-completed"),
      routineEntry(3, "routine-missed"),
      routineEntry(4, "session-completed"),
      routineEntry(5, "session-completed"),
    ];
    expect(longestRoutineRun(activity, 10)).toBe(2);
  });

  it("Never Miss treats an interrupted or technical session as neutral", () => {
    const activity = [
      routineEntry(0, "session-completed"),
      routineEntry(1, "session-interrupted"),
      routineEntry(2, "session-completed"),
    ];
    expect(longestRoutineRun(activity, 10)).toBe(2);
  });

  it("Never Miss groups runs by routine", () => {
    const activity = [
      routineEntry(0, "session-completed", "r1"),
      routineEntry(1, "session-completed", "r2"),
      routineEntry(2, "routine-missed", "r1"),
      routineEntry(3, "session-completed", "r1"),
    ];
    expect(longestRoutineRun(activity, 10)).toBe(1);
  });

  it("Never Miss breaks the run on a session that ended Not completed", () => {
    const activity = [
      routineEntry(0, "session-completed"),
      makeEntry({
        kind: "session-not-completed",
        at: at(2026, 11, 2, 7, 0),
        routineId: "routine-1",
        routineOccurrenceId: "occ-1",
      }),
      routineEntry(2, "session-completed"),
    ];
    expect(longestRoutineRun(activity, 10)).toBe(1);
  });

  it("Never Miss counts only completed sessions at the 10-minute minimum", () => {
    const short = (index: number) =>
      makeEntry({
        kind: "session-completed",
        at: at(2026, 11, 1, 7, 0) + index * 86_400_000,
        minutes: 1,
        routineId: "routine-1",
        routineOccurrenceId: `occ-${index}`,
      });
    expect(longestRoutineRun([short(0), short(1), short(2)], 10)).toBe(0);
    // A short one between two full ones is neutral, not a miss.
    const mixed = [
      routineEntry(0, "session-completed"),
      short(1),
      routineEntry(2, "session-completed"),
    ];
    expect(longestRoutineRun(mixed, 10)).toBe(2);
  });

  it("Never Miss derives the routine from the occurrence id when routineId is missing", () => {
    const routine = "routine-derive";
    const activity = Array.from({ length: 5 }, (_, index) => {
      const start = at(2026, 11, 1, 7, 0) + index * 86_400_000;
      return makeEntry({
        id: `session-${index}`,
        kind: "session-completed",
        at: start + 25 * 60_000,
        minutes: 25,
        routineId: null,
        routineOccurrenceId: `${routine}_${start}`,
      });
    });
    expect(evaluate({ activity })("never-miss").tier).toBe("bronze");
  });

  it("Never Miss orders joined sessions by the occurrence start, not the save time", () => {
    const routine = "routine-1";
    const day = (index: number) => at(2026, 11, index, 7, 0);
    const completion = (index: number, savedAt: number) =>
      makeEntry({
        id: `session-${index}`,
        kind: "session-completed",
        at: savedAt,
        minutes: 25,
        routineId: routine,
        routineOccurrenceId: `${routine}_${day(index)}`,
      });
    const activity = [
      completion(4, day(1)),
      completion(1, day(10)),
      completion(2, day(11)),
      makeEntry({
        kind: "routine-missed",
        at: day(12),
        routineId: routine,
        occurrenceId: `${routine}_${day(3)}`,
        occurrenceAt: day(3),
      }),
    ];
    // Read in occurrence order the run is completed, completed, missed,
    // completed: 2. Read in save order it would look like 3.
    expect(longestRoutineRun(activity, 10)).toBe(2);
  });

  it.each([
    [2, "bronze"],
    [3, "silver"],
    [5, "gold"],
    [8, "diamond"],
  ] as const)("Routine Builder at %i at once is %s", (count, tier) => {
    const routines = Array.from({ length: count }, (_, index) => ({
      id: `r${index}`,
      createdAt: at(2026, 1, 1) + index,
      deletedAt: null,
    }));
    expect(evaluate({ routines })("routine-builder").tier).toBe(tier);
  });

  it("Routine Builder counts the peak, not just the routines alive now", () => {
    const routines = [
      { id: "r1", createdAt: at(2026, 1, 1), deletedAt: at(2026, 6, 1) },
      { id: "r2", createdAt: at(2026, 2, 1), deletedAt: at(2026, 3, 1) },
    ];
    expect(maxConcurrentRoutines(routines)).toBe(2);
  });
});

describe("Modes and focus awards (PRD B.6)", () => {
  it.each([
    [5, "bronze"],
    [25, "silver"],
    [100, "gold"],
    [250, "diamond"],
  ] as const)("Locked In at %i sessions is %s", (count, tier) => {
    expect(evaluate({ sessions: completed(count, { mode: "locked-in" }) })("locked-in").tier).toBe(
      tier,
    );
  });

  it("Locked In ignores other modes", () => {
    expect(evaluate({ sessions: completed(5, { mode: "focused" }) })("locked-in").progress).toBe(0);
  });

  it.each([
    [1, "bronze"],
    [10, "silver"],
    [50, "gold"],
    [100, "diamond"],
  ] as const)("Unbroken at %i sessions is %s", (count, tier) => {
    const sessions = completed(count, { mode: "locked-in", offTaskNudges: 0 });
    expect(evaluate({ sessions })("unbroken").tier).toBe(tier);
  });

  it("Unbroken needs 25 minutes, Focused or Locked in, and no off-task nudge", () => {
    const short = sessionAt("2026-11-20", 24, { offTaskNudges: 0 });
    const relaxed = sessionAt("2026-11-21", 30, { mode: "relaxed", offTaskNudges: 0 });
    const nudged = sessionAt("2026-11-22", 30, { offTaskNudges: 1 });
    expect(evaluate({ sessions: [short, relaxed, nudged] })("unbroken").progress).toBe(0);
    expect(
      evaluate({ sessions: [sessionAt("2026-11-23", 25, { offTaskNudges: 0 })] })("unbroken")
        .earned,
    ).toBe(true);
  });

  it.each([
    [5, "bronze"],
    [25, "silver"],
    [100, "gold"],
    [250, "diamond"],
  ] as const)("Back on Track at %i nudged sessions is %s", (count, tier) => {
    expect(
      evaluate({ sessions: completed(count, { offTaskNudges: 1 }) })("back-on-track").tier,
    ).toBe(tier);
  });

  it.each([
    [1, "bronze"],
    [10, "silver"],
    [50, "gold"],
    [100, "diamond"],
  ] as const)("Second Wind at %i extended sessions is %s", (count, tier) => {
    expect(
      evaluate({ sessions: completed(count, { extensionsMinutes: [5] }) })("second-wind").tier,
    ).toBe(tier);
  });

  it.each([
    [5, "bronze"],
    [25, "silver"],
    [100, "gold"],
    [250, "diamond"],
  ] as const)("Hands On at %i offline sessions is %s", (count, tier) => {
    expect(
      evaluate({ sessions: completed(count, { place: "offline", mode: null }) })("hands-on").tier,
    ).toBe(tier);
  });
});

describe("Time of day and long sessions (PRD B.7)", () => {
  it("Early Bird: a completed session that starts before 7 am", () => {
    const session = makeSession(at(2026, 11, 20, 6, 59));
    expect(evaluate({ sessions: [session] })("early-bird").earned).toBe(true);
    const seven = makeSession(at(2026, 11, 21, 7, 0));
    expect(evaluate({ sessions: [seven] })("early-bird").earned).toBe(false);
  });

  it("Early Bird uses the recorded zone", () => {
    // 11:30 UTC in January is 06:30 in New York, 12:30 in Berlin.
    const session = makeSession(Date.UTC(2026, 0, 20, 11, 30));
    expect(
      evaluate({ sessions: [session], profile: { ...PROFILE, timeZone: "America/New_York" } })(
        "early-bird",
      ).earned,
    ).toBe(true);
    expect(
      evaluate({ sessions: [session], profile: { ...PROFILE, timeZone: "Europe/Berlin" } })(
        "early-bird",
      ).earned,
    ).toBe(false);
  });

  it("Night Owl: a completed session that starts after 10 pm", () => {
    const ten = makeSession(at(2026, 11, 20, 22, 0));
    expect(evaluate({ sessions: [ten] })("night-owl").earned).toBe(false);
    expect(evaluate({ sessions: [makeSession(at(2026, 11, 20, 22, 1))] })("night-owl").earned).toBe(
      true,
    );
    expect(
      evaluate({ sessions: [makeSession(at(2026, 11, 21, 21, 59))] })("night-owl").earned,
    ).toBe(false);
  });

  it("Night Owl uses the recorded zone", () => {
    // 03:01 UTC is 22:01 the night before in New York.
    const session = makeSession(Date.UTC(2026, 10, 21, 3, 1));
    expect(
      evaluate({ sessions: [session], profile: { ...PROFILE, timeZone: "America/New_York" } })(
        "night-owl",
      ).earned,
    ).toBe(true);
    expect(evaluate({ sessions: [session] })("night-owl").earned).toBe(false);
  });

  it("The Long Haul and Marathon: one long session", () => {
    const hour = sessionAt("2026-11-20", 60);
    const almost = sessionAt("2026-11-21", 59);
    expect(evaluate({ sessions: [hour] })("long-haul").earned).toBe(true);
    expect(evaluate({ sessions: [almost] })("long-haul").earned).toBe(false);

    const twoHours = sessionAt("2026-11-22", 120);
    const almostTwo = sessionAt("2026-11-23", 119);
    expect(evaluate({ sessions: [twoHours] })("marathon").earned).toBe(true);
    expect(evaluate({ sessions: [almostTwo] })("marathon").earned).toBe(false);
  });

  it("a long session can earn several one-off awards at once", () => {
    const session = makeSession(at(2026, 11, 20, 6, 0), {
      durationMinutes: 120,
      mode: "locked-in",
    });
    const progress = evaluate({ sessions: [session] });
    expect(progress("early-bird").earned).toBe(true);
    expect(progress("long-haul").earned).toBe(true);
    expect(progress("marathon").earned).toBe(true);
    expect(progress("unbroken").earned).toBe(true);
  });
});

describe("Badge Collector (PRD B.8)", () => {
  it("counts other awards, never itself", () => {
    const known: AwardRecord[] = [
      "first-anchor",
      "game-plan",
      "screen-time",
      "off-the-grid",
      "safe-harbour",
    ].map((id) => ({ id, tier: null, progress: 1, earnedAt: 1, seenAt: null }));
    const withItself: AwardRecord[] = [
      ...known,
      { id: "badge-collector", tier: "gold", progress: 25, earnedAt: 1, seenAt: null },
    ];
    const progress = evaluate({ awards: withItself });
    expect(progress("badge-collector").progress).toBe(5);
    expect(progress("badge-collector").tier).toBe("bronze");
  });

  it("reaches its higher tiers from awards already earned", () => {
    const known: AwardRecord[] = [
      "first-anchor",
      "meet-buddy",
      "game-plan",
      "screen-time",
      "off-the-grid",
      "creature-of-habit",
      "safe-harbour",
      "try-them-all",
      "anchored",
      "deep-water",
      "buddy-noticed",
      "double-shift",
      "on-a-roll",
      "show-up",
      "weekend-warrior",
      "right-on-time",
      "never-miss",
      "routine-builder",
      "locked-in",
      "unbroken",
      "back-on-track",
      "second-wind",
      "hands-on",
      "early-bird",
      "night-owl",
      "long-haul",
      "marathon",
    ].map((id) => ({ id, tier: "bronze" as const, progress: 1, earnedAt: 1, seenAt: null }));
    expect(known).toHaveLength(27);
    const progress = evaluate({ awards: known });
    expect(progress("badge-collector").progress).toBe(27);
    expect(progress("badge-collector").tier).toBe("diamond");
  });
});

describe("planning award writes", () => {
  it("plans an earned award and its upgrade separately", () => {
    const six = computeAwards({ ...BASE, sessions: completed(6) });
    const anchored = six.find((value) => value.id === "anchored");
    expect(anchored?.tier).toBe("bronze");

    const first = pendingAwardChanges(six, []).find((change) => change.award.id === "anchored");
    expect(first).toMatchObject({ change: "earned", celebrate: true, tier: "bronze" });

    const twentyFive = computeAwards({ ...BASE, sessions: completed(25) });
    const upgrade = pendingAwardChanges(twentyFive, [
      { id: "anchored", tier: "bronze", progress: 6, earnedAt: 1, seenAt: 1 },
    ]).find((change) => change.award.id === "anchored");
    expect(upgrade).toMatchObject({ change: "upgraded", celebrate: true, tier: "silver" });
  });

  it("writes progress for a locked countable award without celebrating", () => {
    const relaxed = completed(1, { mode: "relaxed" })[0] as ProgressSession;
    const focused = completed(1, { mode: "focused" })[0] as ProgressSession;
    const computed = computeAwards({ ...BASE, sessions: [relaxed, focused] });
    const change = pendingAwardChanges(computed, []).find(
      (candidate) => candidate.award.id === "try-them-all",
    );
    expect(change).toMatchObject({ change: "progress", celebrate: false, progress: 2, tier: null });
  });

  it("does not celebrate an award that is already earned at the same tier", () => {
    const computed = computeAwards({ ...BASE, sessions: completed(6) });
    const change = pendingAwardChanges(computed, [
      { id: "anchored", tier: "bronze", progress: 5, earnedAt: 1, seenAt: null },
    ]).find((candidate) => candidate.award.id === "anchored");
    expect(change).toMatchObject({ change: "progress", celebrate: false, tier: "bronze" });
  });
});

function laterDays(count: number, first: string): ProgressSession[] {
  return Array.from({ length: count }, (_, index) => sessionAt(addDays(first, index), 25));
}
