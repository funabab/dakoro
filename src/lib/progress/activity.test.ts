import { describe, expect, it } from "vitest";
import { at, makeSession } from "#test/progress-fixtures";
import {
  activityItem,
  awardActivity,
  awardActivityId,
  extensionActivity,
  routineActivity,
  sessionActivity,
  sessionActivityId,
} from "./activity";

describe("the activity log model (PRD 9.12)", () => {
  it("logs a completed session once, with the details awards need", () => {
    const session = makeSession(at(2026, 11, 20, 9, 0), {
      durationMinutes: 25,
      extensionsMinutes: [5],
      planGiven: true,
      completionSource: "buddy",
      verdict: "done",
      offTaskNudges: 2,
      idleNudges: 1,
      routineOccurrenceId: "occ-1",
    });
    const entry = sessionActivity(session, { routineId: "routine-1" });
    expect(entry).toMatchObject({
      id: sessionActivityId(session.id),
      kind: "session-completed",
      sessionId: session.id,
      outcome: "completed",
      place: "on-screen",
      mode: "focused",
      minutes: 30,
      completionSource: "buddy",
      verdict: "done",
      planGiven: true,
      offTaskNudges: 2,
      idleNudges: 1,
      extensionsCount: 1,
      routineId: "routine-1",
      routineOccurrenceId: "occ-1",
    });
  });

  it("uses one kind per recorded outcome", () => {
    expect(sessionActivity(makeSession(at(2026, 11, 20), { outcome: "completed" })).kind).toBe(
      "session-completed",
    );
    expect(sessionActivity(makeSession(at(2026, 11, 20), { outcome: "not-completed" })).kind).toBe(
      "session-not-completed",
    );
    expect(sessionActivity(makeSession(at(2026, 11, 20), { outcome: "interrupted" })).kind).toBe(
      "session-interrupted",
    );
    expect(
      sessionActivity(
        makeSession(at(2026, 11, 20), {
          outcome: "technical-issue",
          technicalIssue: "on-device model unavailable",
        }),
      ),
    ).toMatchObject({ kind: "session-technical-issue", issue: "on-device model unavailable" });
  });

  it("keeps the same ids so a retry cannot duplicate an entry", () => {
    expect(sessionActivityId("s1")).toBe("session-s1");
    expect(awardActivityId("anchored", "gold")).toBe("award-anchored-gold");
    expect(awardActivityId("first-anchor", null)).toBe("award-first-anchor");
  });

  it("builds extension, routine and award entries", () => {
    expect(extensionActivity("s1", 5, "ext-1")).toEqual({
      id: "ext-1",
      kind: "session-extended",
      sessionId: "s1",
      minutes: 5,
    });
    expect(
      routineActivity("routine-missed", {
        routineId: "r1",
        routineName: "Morning reading",
        occurrenceId: "occ-2",
        occurrenceAt: at(2026, 11, 18, 7, 0),
        id: "missed-occ-2",
      }),
    ).toMatchObject({
      id: "missed-occ-2",
      kind: "routine-missed",
      routineId: "r1",
      routineName: "Morning reading",
      occurrenceId: "occ-2",
    });
    expect(awardActivity("anchored", "silver", "upgraded")).toEqual({
      id: "award-anchored-silver",
      kind: "award",
      awardId: "anchored",
      tier: "silver",
      change: "upgraded",
    });
  });

  it("turns each entry into readable copy", () => {
    const item = (entry: Omit<Parameters<typeof activityItem>[0], "id" | "at">) =>
      activityItem({ at: at(2026, 11, 20, 10, 0), id: "e", ...entry });
    expect(
      item({
        kind: "session-completed",
        minutes: 25,
        mode: "locked-in",
        completionSource: "buddy",
      }),
    ).toMatchObject({
      tone: "done",
      title: "Session completed",
      detail: "25 min · Locked in · Buddy saw you were done",
    });
    expect(
      item({ kind: "session-completed", minutes: 25, place: "offline", completionSource: "user" }),
    ).toMatchObject({ detail: "25 min · Offline · You confirmed" });
    expect(item({ kind: "routine-missed", routineName: "Morning reading" })).toMatchObject({
      tone: "missed",
      title: "You missed Morning reading",
    });
    expect(item({ kind: "routine-skipped", routineName: "Morning reading" })).toMatchObject({
      title: "You skipped Morning reading",
    });
    expect(item({ kind: "routine-created", routineName: "Morning reading" })).toMatchObject({
      title: "You created the routine Morning reading",
    });
    expect(item({ kind: "award", awardId: "first-anchor", change: "earned" })).toMatchObject({
      tone: "award",
      title: "Earned First Anchor",
    });
    expect(
      item({ kind: "award", awardId: "anchored", tier: "silver", change: "upgraded" }),
    ).toMatchObject({ title: "Upgraded Anchored to Silver" });
  });
});
