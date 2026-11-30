import { describe, expect, it } from "vitest";
import {
  beginSession,
  createTestSession,
  inAwaiting,
  inEnding,
  inLifecycleChild,
  settle,
} from "#test/session-harness";

import {
  ALL_QUIET_NUDGE_LINES,
  CLOUD_LIMIT_LINE,
  NUDGE_LINES,
  nudgeLine,
  nudgeTurn,
  QUIET_NUDGE_LINES,
} from "./messages";

const MINUTE = 60_000;
const QUIET = { conversation: false, autoOpenPip: false };

/**
 * A device without Gemini Nano (PRD 9.4, 9.7): nothing a person says or
 * types to Buddy may go to the cloud, so Buddy asks for no plan and does not
 * ask what got in the way.
 */
describe("a session without a conversation", () => {
  it("skips the plan question: on-screen goes straight to Share", async () => {
    const session = createTestSession({ settings: QUIET });
    session.actor.send({ type: "SET_GOAL", goal: "Finish lesson 4" });
    session.actor.send({ type: "SET_PLACE", place: "on-screen" });
    session.actor.send({ type: "SET_DURATION", minutes: 25 });
    session.actor.send({ type: "SET_MODE", mode: "focused" });
    session.actor.send({ type: "START" });
    await settle();

    expect(inLifecycleChild(session.actor, "intro", "greeting")).toBe(false);
    expect(session.actor.getSnapshot().context).toMatchObject({ plan: null, planGiven: false });
    expect(session.spies.buddyReply).not.toHaveBeenCalled();

    // A plan typed anyway is ignored: it is never recorded or answered.
    session.actor.send({ type: "SUBMIT_PLAN", plan: "read, then answer the questions" });
    await settle();
    expect(session.actor.getSnapshot().context.plan).toBeNull();
    expect(session.spies.buddyReply).not.toHaveBeenCalled();
  });

  it("skips the plan question: offline waits for Start", async () => {
    const session = createTestSession({ settings: QUIET });
    session.actor.send({ type: "SET_GOAL", goal: "Read chapter 2" });
    session.actor.send({ type: "SET_PLACE", place: "offline" });
    session.actor.send({ type: "SET_DURATION", minutes: 25 });
    session.actor.send({ type: "START" });
    await settle();
    expect(inLifecycleChild(session.actor, "intro", "ready")).toBe(true);
  });

  it("gives the judge no plan", async () => {
    const session = createTestSession({ settings: QUIET });
    await beginSession(session, { mode: "relaxed", plan: "a plan that must not be used" });
    session.clock.increment(25 * MINUTE);
    await settle();
    expect(session.spies.judge).toHaveBeenCalledOnce();
    expect(session.spies.judge.mock.calls[0]?.[0]).toMatchObject({ plan: null });
  });

  it("doesn't ask what got in the way: it encourages and offers the next step", async () => {
    const session = createTestSession({ settings: QUIET });
    await beginSession(session, { place: "offline" });
    session.clock.increment(25 * MINUTE);
    await settle();
    expect(session.actor.getSnapshot().context.question).toBe("did-finish");

    session.actor.send({ type: "DID_FINISH", finished: false });
    await settle();

    const { context } = session.actor.getSnapshot();
    expect(context.question).toBe("extend-or-end");
    expect(context.whatGotInTheWay).toBeNull();
    expect(context.encouragement).not.toBeNull();
    expect(inEnding(session.actor, "awaiting")).toBe(true);
    expect(inAwaiting(session.actor, "active")).toBe(true);
    expect(session.spies.buddyReply).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: "encouragement", whatGotInTheWay: "" }),
      expect.anything(),
    );

    // An answer typed anyway goes nowhere.
    session.actor.send({ type: "WHAT_GOT_IN_THE_WAY", answer: "my landlord called" });
    await settle();
    expect(session.actor.getSnapshot().context.whatGotInTheWay).toBeNull();
  });

  it("keeps the conversation on a device with Gemini Nano", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    await beginSession(session, { place: "offline" });
    session.clock.increment(25 * MINUTE);
    await settle();
    session.actor.send({ type: "DID_FINISH", finished: false });
    await settle();
    expect(session.actor.getSnapshot().context.question).toBe("what-got-in-the-way");
  });
});

describe("nudges without a conversation", () => {
  it("say what Buddy noticed and offer the way out, with no question", async () => {
    const session = createTestSession({ settings: { ...QUIET, speaksAloud: true } });
    await beginSession(session, { mode: "locked-in" });
    expect(session.spies.prepareNudgeLines).toHaveBeenLastCalledWith([...ALL_QUIET_NUDGE_LINES]);

    for (let frame = 0; frame < 6; frame += 1) {
      session.clock.increment(15_000);
      session.actor.send({ type: "FRAME_READ", verdict: "off-task", changed: true });
      await settle();
    }

    expect(session.actor.getSnapshot().context.watch.nudge).toBe("off-task");
    const line = QUIET_NUDGE_LINES["off-task"][0] ?? "";
    expect(line).not.toContain("?");
    expect(session.spies.speak).toHaveBeenCalledWith(line);
    expect(session.spies.speak).not.toHaveBeenCalledWith(NUDGE_LINES["off-task"]);
    expect(session.spies.notify).toHaveBeenCalledWith({
      kind: "nudge",
      nudge: "off-task",
      line,
    });
  });

  it("are the usual questions on a device with Gemini Nano", () => {
    expect(nudgeLine("off-task", true)).toBe(NUDGE_LINES["off-task"]);
    expect(nudgeLine("idle", true)).toBe(NUDGE_LINES.idle);
    expect(nudgeLine("idle", false)).toBe(QUIET_NUDGE_LINES.idle[0]);
    expect(ALL_QUIET_NUDGE_LINES).toHaveLength(6);
    for (const line of ALL_QUIET_NUDGE_LINES) {
      expect(line).toMatch(/^I noticed/);
      expect(line).toMatch(/or end here\.$/);
      expect(line).not.toContain("?");
    }
  });

  it("vary from one stretch to the next, and hold still while one is up", () => {
    const first = { offTaskNudges: 1, offTaskStreakNudges: 1, idleNudges: 0, idleStreakNudges: 0 };
    const repeated = { ...first, offTaskNudges: 3, offTaskStreakNudges: 3 };
    const second = { offTaskNudges: 4, offTaskStreakNudges: 1, idleNudges: 0, idleStreakNudges: 0 };
    expect(nudgeTurn(first)).toBe(0);
    // Repeats inside one stretch are for the judge only: the words don't flip.
    expect(nudgeTurn(repeated)).toBe(0);
    expect(nudgeTurn(second)).toBe(3);
    const said = [0, 1, 2, 3].map((turn) => nudgeLine("off-task", false, turn));
    expect(new Set(said.slice(0, 3)).size).toBe(3);
    expect(said[3]).toBe(said[0]);
    // A device with Nano keeps its one question whatever the turn.
    expect(nudgeLine("off-task", true, 2)).toBe(NUDGE_LINES["off-task"]);
  });
});

describe("the cloud model's limit during a session (PRD 9.6)", () => {
  it("stops sharing at once, says so, and ends the session as Interrupted", async () => {
    const session = createTestSession({ settings: { ...QUIET, speaksAloud: true } });
    await beginSession(session, { mode: "focused" });
    session.clock.increment(3 * MINUTE);
    session.spies.stopShare.mockClear();

    session.emitScreen({ type: "CLOUD_LIMIT" });
    await settle();

    const snapshot = session.actor.getSnapshot();
    expect(snapshot.matches("finished")).toBe(true);
    expect(snapshot.context.outcome).toBe("interrupted");
    expect(snapshot.context.technicalIssue).toBeNull();
    expect(session.spies.stopShare).toHaveBeenCalled();
    expect(session.spies.screenUnwatch).toHaveBeenCalled();
    expect(session.spies.stopVoice).toHaveBeenCalled();
    expect(session.spies.speak).toHaveBeenLastCalledWith(CLOUD_LIMIT_LINE);
    // Recorded as the neutral outcome, never as not completed.
    expect(session.spies.persistenceFinish.mock.calls[0]?.[0]).toMatchObject({
      outcome: "interrupted",
    });
    // No judge is asked about a session that was cut short by the limit.
    expect(session.spies.judge).not.toHaveBeenCalled();
  });

  it("is ignored outside the watching state", async () => {
    const session = createTestSession({ settings: QUIET });
    await beginSession(session, { place: "offline" });
    session.actor.send({ type: "CLOUD_LIMIT" });
    await settle();
    expect(session.actor.getSnapshot().matches("finished")).toBe(false);
  });
});
