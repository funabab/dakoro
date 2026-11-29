import { describe, expect, it } from "vitest";
import { countsForAwards, sessionLengthMinutes } from "./session";
import { at, makeSession } from "./test-support";

const MINUTE = 60_000;

describe("how long a session counted for awards (PRD B.1)", () => {
  it("uses the planned length when the session ran to its end", () => {
    const session = makeSession(at(2026, 11, 20, 9, 0), { durationMinutes: 25 });
    expect(sessionLengthMinutes(session)).toBe(25);
  });

  it("uses the time it really ran when the user ended early", () => {
    const session = makeSession(at(2026, 11, 20, 9, 0), {
      durationMinutes: 60,
      endedAt: at(2026, 11, 20, 9, 12),
    });
    expect(sessionLengthMinutes(session)).toBe(12);
  });

  it("adds every extension to the planned length", () => {
    const session = makeSession(at(2026, 11, 20, 9, 0), {
      durationMinutes: 25,
      extensionsMinutes: [5, 10],
      endedAt: at(2026, 11, 20, 9, 40),
    });
    expect(sessionLengthMinutes(session)).toBe(40);
  });

  it("never counts more than the session was set for", () => {
    const session = makeSession(at(2026, 11, 20, 9, 0), {
      durationMinutes: 25,
      endedAt: at(2026, 11, 20, 10, 0),
    });
    expect(sessionLengthMinutes(session)).toBe(25);
  });

  it("tolerates the timer and save landing a few seconds apart", () => {
    const session = makeSession(at(2026, 11, 20, 9, 0), {
      durationMinutes: 25,
      endedAt: at(2026, 11, 20, 9, 0) + 25 * MINUTE - 4_000,
    });
    expect(sessionLengthMinutes(session)).toBe(25);
    const short = makeSession(at(2026, 11, 20, 9, 0), {
      durationMinutes: 25,
      endedAt: at(2026, 11, 20, 9, 0) + 25 * MINUTE - 20_000,
    });
    expect(sessionLengthMinutes(short)).toBe(24);
  });

  it("gives a broken record no time", () => {
    const backwards = makeSession(at(2026, 11, 20, 9, 0), {
      endedAt: at(2026, 11, 20, 8, 0),
    });
    expect(sessionLengthMinutes(backwards)).toBe(0);
    const missing = makeSession(at(2026, 11, 20, 9, 0), { endedAt: Number.NaN });
    expect(sessionLengthMinutes(missing)).toBe(0);
  });

  it("counts only completed sessions that reach the minimum", () => {
    const completed = makeSession(at(2026, 11, 20, 9, 0), { durationMinutes: 10 });
    expect(countsForAwards(completed, 10)).toBe(true);
    expect(countsForAwards(completed, 11)).toBe(false);
    expect(countsForAwards({ ...completed, outcome: "not-completed" }, 10)).toBe(false);
    expect(countsForAwards({ ...completed, outcome: "interrupted" }, 10)).toBe(false);
  });
});
