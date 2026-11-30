import { describe, expect, it } from "vitest";
import { beginSession, createTestSession, settle } from "#test/session-harness";
import {
  isNeutralOutcome,
  isUnrecordedOutcome,
  SESSION_RECORD_FIELDS,
  toSessionRecord,
  toSessionStartRecord,
} from "./record";

describe("session records (PRD 9.7)", () => {
  it("cannot build a start record before the session starts", () => {
    const session = createTestSession();
    expect(() => toSessionStartRecord(session.actor.getSnapshot().context)).toThrow(
      /before the session starts/,
    );
  });

  it("records an offline session with no mode and a copy of the key names", async () => {
    const session = createTestSession();
    await beginSession(session, { place: "offline", plan: "Read chapter 4" });
    const context = session.actor.getSnapshot().context;

    const record = toSessionStartRecord(context);
    expect(record).toMatchObject({
      id: "session-1",
      place: "offline",
      mode: null,
      planGiven: true,
      routineOccurrenceId: null,
    });
    expect(record.keyNames).not.toBe(context.keyNames);
  });

  it("cannot build an outcome record without an outcome", async () => {
    const session = createTestSession();
    await beginSession(session, { place: "offline" });
    const context = session.actor.getSnapshot().context;
    expect(() => toSessionRecord({ ...context, outcome: null })).toThrow(/outcome must be set/);
  });

  it("keeps the outcome fields and drops the log, plan and answer", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    session.spies.judge.mockResolvedValue({ verdict: "not-done", summary: "Some drift." });
    await beginSession(session, { mode: "relaxed", plan: "Read the chapter" });
    session.clock.increment(25 * 60_000);
    await settle();
    session.actor.send({ type: "FINISHED_ANYWAY", finishedAnyway: false });
    session.actor.send({ type: "WHAT_GOT_IN_THE_WAY", answer: "A secret" });
    await settle();
    session.actor.send({ type: "END" });
    await settle();

    const record = toSessionRecord(session.actor.getSnapshot().context);
    expect(record).toMatchObject({
      outcome: "not-completed",
      verdict: "not-done",
      summary: "Some drift.",
    });
    expect(Object.keys(record).sort()).toEqual([...SESSION_RECORD_FIELDS].sort());
    expect(JSON.stringify(record)).not.toContain("Read the chapter");
    expect(JSON.stringify(record)).not.toContain("A secret");
  });

  it("names the outcomes that never touch a streak and the one never saved", () => {
    expect(isNeutralOutcome("interrupted")).toBe(true);
    expect(isNeutralOutcome("technical-issue")).toBe(true);
    expect(isNeutralOutcome("completed")).toBe(false);
    expect(isNeutralOutcome("not-completed")).toBe(false);
    expect(isUnrecordedOutcome("cancelled")).toBe(true);
    expect(isUnrecordedOutcome("completed")).toBe(false);
  });

  it("has no storage field for the log, plan or what got in the way", () => {
    expect(SESSION_RECORD_FIELDS).not.toContain("log");
    expect(SESSION_RECORD_FIELDS).not.toContain("plan");
    expect(SESSION_RECORD_FIELDS).not.toContain("whatGotInTheWay");
  });
});
