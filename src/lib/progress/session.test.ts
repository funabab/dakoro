import { describe, expect, it } from "vitest";
import { at, makeSession } from "#test/progress-fixtures";
import { countsForAwards, sessionLengthMinutes } from "./session";

describe("how long a session counted for awards (PRD B.1)", () => {
  it("uses the planned length when the session ran to its end", () => {
    const session = makeSession(at(2026, 11, 20, 9, 0), { durationMinutes: 25 });
    expect(sessionLengthMinutes(session)).toBe(25);
  });

  it("uses the time it really ran when the user ended early", () => {
    const session = makeSession(at(2026, 11, 20, 9, 0), {
      durationMinutes: 60,
      workedMinutes: 12,
      endedAt: at(2026, 11, 20, 9, 12),
    });
    expect(sessionLengthMinutes(session)).toBe(12);
  });

  it("does not count the time spent in the end flow after an early end", () => {
    // Ended at 5 minutes, answered the prompts 10 minutes later. The save's
    // endedAt is 15 minutes after the start, but only 5 were worked.
    const session = makeSession(at(2026, 11, 20, 9, 0), {
      durationMinutes: 60,
      workedMinutes: 5,
      endedAt: at(2026, 11, 20, 9, 15),
    });
    expect(sessionLengthMinutes(session)).toBe(5);
    expect(countsForAwards(session, 10)).toBe(false);
  });

  it("adds every extension to the planned length", () => {
    const session = makeSession(at(2026, 11, 20, 9, 0), {
      durationMinutes: 25,
      extensionsMinutes: [5, 10],
      workedMinutes: 40,
      endedAt: at(2026, 11, 20, 9, 40),
    });
    expect(sessionLengthMinutes(session)).toBe(40);
  });

  it("never counts more than the session was set for", () => {
    const session = makeSession(at(2026, 11, 20, 9, 0), {
      durationMinutes: 25,
      workedMinutes: 60,
      endedAt: at(2026, 11, 20, 10, 0),
    });
    expect(sessionLengthMinutes(session)).toBe(25);
  });

  it("gives a broken record no time", () => {
    const missing = makeSession(at(2026, 11, 20, 9, 0), {
      workedMinutes: Number.NaN,
    });
    expect(sessionLengthMinutes(missing)).toBe(0);
    const negative = makeSession(at(2026, 11, 20, 9, 0), { workedMinutes: -5 });
    expect(sessionLengthMinutes(negative)).toBe(0);
  });

  it("counts only completed sessions that reach the minimum", () => {
    const completed = makeSession(at(2026, 11, 20, 9, 0), { durationMinutes: 10 });
    expect(countsForAwards(completed, 10)).toBe(true);
    expect(countsForAwards(completed, 11)).toBe(false);
    expect(countsForAwards({ ...completed, outcome: "not-completed" }, 10)).toBe(false);
    expect(countsForAwards({ ...completed, outcome: "interrupted" }, 10)).toBe(false);
  });
});
