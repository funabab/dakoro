import { describe, expect, it } from "vitest";
import {
  beginSession,
  createTestSession,
  inAwaiting,
  inEnding,
  inLifecycleChild,
  settle,
} from "#test/session-harness";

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
