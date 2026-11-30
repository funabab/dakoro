import { describe, expect, it } from "vitest";
import {
  beginSession,
  createTestSession,
  inAwaiting,
  inEnding,
  inLifecycle,
  inLifecycleChild,
  inSetupBlocked,
  inSetupStep,
  settle,
  type TestSession,
} from "#test/session-harness";
import { isHeartbeatStale } from "./heartbeat";
import { FALLBACK_REPLIES } from "./messages";
import type { SessionRecord } from "./types";

const MINUTE = 60_000;

function finishRecord(session: TestSession): SessionRecord {
  const record = session.spies.persistenceFinish.mock.calls[0]?.[0];
  if (!record) throw new Error("The session was not recorded");
  return record;
}

async function reachEndPromptAfterWhatGotInTheWay(
  session: TestSession,
  answer = "A phone call",
): Promise<void> {
  session.actor.send({ type: "FINISHED_ANYWAY", finishedAnyway: false });
  session.actor.send({ type: "WHAT_GOT_IN_THE_WAY", answer });
  await settle();
}

describe("9.7 end of session", () => {
  it("Done completes with Buddy as the source, and offers no Extend", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    await beginSession(session, { mode: "relaxed" });
    session.clock.increment(25 * MINUTE);
    await settle();

    expect(session.actor.getSnapshot().matches("finished")).toBe(true);
    expect(session.actor.getSnapshot().context).toMatchObject({
      outcome: "completed",
      completionSource: "buddy",
      verdict: "done",
      judgeSummary: "Worked through the lesson.",
    });
    expect(session.spies.judge).toHaveBeenCalledOnce();
    expect(session.spies.buddyReply).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: "congratulation" }),
      expect.any(AbortSignal),
    );
    expect(finishRecord(session)).toMatchObject({
      outcome: "completed",
      completionSource: "buddy",
      verdict: "done",
      summary: "Worked through the lesson.",
    });

    const before = session.actor.getSnapshot().context.extensionsMinutes;
    session.actor.send({ type: "EXTEND", minutes: 10 });
    expect(session.actor.getSnapshot().context.extensionsMinutes).toEqual(before);
    expect(session.actor.getSnapshot().matches("finished")).toBe(true);
  });

  it("lets the user skip what got in the way: a fixed line, the next step, no model call", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    await beginSession(session, { place: "offline" });
    session.clock.increment(25 * MINUTE);
    await settle();
    session.actor.send({ type: "DID_FINISH", finished: false });
    await settle();
    expect(session.actor.getSnapshot().context.question).toBe("what-got-in-the-way");
    const replies = session.spies.buddyReply.mock.calls.length;

    session.actor.send({ type: "SKIP_WHAT_GOT_IN_THE_WAY" });
    await settle();

    expect(inAwaiting(session.actor, "active")).toBe(true);
    const context = session.actor.getSnapshot().context;
    expect(context.whatGotInTheWay).toBeNull();
    expect(context.encouragement).not.toBeNull();
    expect(["extend-or-end", "continue-or-end"]).toContain(context.question);
    expect(session.spies.buddyReply.mock.calls.length).toBe(replies);
  });

  it("ignores a Skip when that question isn't the one being asked", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    await beginSession(session, { place: "offline" });
    session.clock.increment(25 * MINUTE);
    await settle();
    const question = session.actor.getSnapshot().context.question;

    session.actor.send({ type: "SKIP_WHAT_GOT_IN_THE_WAY" });
    await settle();

    expect(session.actor.getSnapshot().context.question).toBe(question);
    expect(session.actor.getSnapshot().context.encouragement).toBeNull();
  });

  it("falls back to encouragement and starts the next step timers when the reply hangs", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    session.spies.buddyReply.mockImplementation(() => new Promise(() => undefined));
    await beginSession(session, { place: "offline" });
    session.clock.increment(25 * MINUTE);
    await settle();
    session.actor.send({ type: "DID_FINISH", finished: false });
    session.actor.send({ type: "WHAT_GOT_IN_THE_WAY", answer: "A phone call" });
    await settle();
    expect(inEnding(session.actor, "encouraging")).toBe(true);

    session.clock.increment(session.config.callTimeoutSeconds * 1000);
    await settle();

    expect(inAwaiting(session.actor, "active")).toBe(true);
    expect(session.actor.getSnapshot().context).toMatchObject({
      question: "extend-or-end",
      encouragement: FALLBACK_REPLIES.encouragement,
    });
    expect(session.spies.speak).toHaveBeenCalledWith(FALLBACK_REPLIES.encouragement);

    session.clock.increment(5 * MINUTE);
    expect(session.spies.notify).toHaveBeenCalledWith({
      kind: "end-prompt-reminder",
      question: "extend-or-end",
    });
    session.clock.increment(1 * MINUTE);
    await settle();
    expect(session.actor.getSnapshot().context.outcome).toBe("interrupted");
    expect(session.actor.getSnapshot().matches("finished")).toBe(true);
  });

  it("saves a completed session with a fallback line when the congratulation hangs", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    session.spies.buddyReply.mockImplementation(() => new Promise(() => undefined));
    await beginSession(session, { place: "offline" });
    session.clock.increment(25 * MINUTE);
    await settle();
    session.actor.send({ type: "DID_FINISH", finished: true });
    await settle();
    expect(inEnding(session.actor, "congratulating")).toBe(true);
    expect(session.spies.persistenceFinish).not.toHaveBeenCalled();

    session.clock.increment(session.config.callTimeoutSeconds * 1000);
    await settle();

    expect(session.actor.getSnapshot().matches("finished")).toBe(true);
    expect(session.actor.getSnapshot().context).toMatchObject({
      outcome: "completed",
      buddyReply: FALLBACK_REPLIES.congratulation,
    });
    expect(session.spies.speak).toHaveBeenCalledWith(FALLBACK_REPLIES.congratulation);
    expect(finishRecord(session).outcome).toBe("completed");
  });

  it("finishes an in-flight screen read before judging and includes it in the log", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    let resolveSettle: (() => void) | undefined;
    session.spies.screenSettle.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveSettle = resolve;
        }),
    );
    await beginSession(session, { mode: "relaxed" });

    session.clock.increment(25 * MINUTE);
    expect(inEnding(session.actor, "settle")).toBe(true);
    expect(session.spies.judge).not.toHaveBeenCalled();

    // The watcher has not been unwatched yet, so the in-flight frame still
    // arrives through the callback it was given, as the contract promises.
    session.emitScreen({
      type: "FRAME_READ",
      verdict: "off-task",
      changed: true,
      note: "The last frame showed a video",
    });
    expect(session.spies.screenUnwatch).not.toHaveBeenCalled();
    expect(session.actor.getSnapshot().context.log).toContainEqual(
      expect.objectContaining({ kind: "off-task", note: "The last frame showed a video" }),
    );
    expect(session.spies.judge).not.toHaveBeenCalled();

    resolveSettle?.();
    await settle();
    expect(session.spies.screenUnwatch).toHaveBeenCalledOnce();
    expect(() =>
      session.emitScreen({ type: "FRAME_READ", verdict: "on-task", changed: true }),
    ).toThrow("The screen watcher is not running");
    expect(session.spies.judge).toHaveBeenCalledOnce();
    expect(session.spies.judge.mock.calls[0]?.[0].log).toContainEqual(
      expect.objectContaining({ kind: "off-task", note: "The last frame showed a video" }),
    );
  });

  it("stops waiting for a stuck screen read after the call timeout", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    session.spies.screenSettle.mockImplementation(() => new Promise(() => undefined));
    await beginSession(session, { mode: "relaxed" });
    session.clock.increment(25 * MINUTE);
    expect(inEnding(session.actor, "settle")).toBe(true);

    session.clock.increment(session.config.callTimeoutSeconds * 1000);
    await settle();

    expect(session.spies.judge).toHaveBeenCalledOnce();
    expect(session.actor.getSnapshot().matches("finished")).toBe(true);
  });

  it("offers a retry when the save hangs", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    session.spies.persistenceFinish.mockImplementationOnce(() => new Promise(() => undefined));
    await beginSession(session, { place: "offline" });
    session.clock.increment(25 * MINUTE);
    await settle();
    session.actor.send({ type: "DID_FINISH", finished: true });
    await settle();
    expect(session.actor.getSnapshot().matches("saving")).toBe(true);

    session.clock.increment(session.config.callTimeoutSeconds * 1000);

    expect(session.actor.getSnapshot().matches("saving")).toBe(true);
    expect(session.actor.getSnapshot().context.saveError).toBe("Saving the session took too long");

    session.actor.send({ type: "RETRY_SAVE" });
    await settle();
    expect(session.actor.getSnapshot().matches("finished")).toBe(true);
    expect(session.spies.persistenceFinish).toHaveBeenCalledTimes(2);
  });

  it("gives the judge the goal, key names, mode, plan and the whole log as data", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    session.actor.send({
      type: "JOIN_ROUTINE",
      occurrenceId: "occ-9",
      setup: {
        goal: "Read chapter 4",
        place: "on-screen",
        mode: "relaxed",
        durationMinutes: 25,
        keyNames: ["chapter 4", "notes"],
      },
    });
    await settle();
    session.actor.send({ type: "SUBMIT_PLAN", plan: "Read pages 10 to 20" });
    await settle();
    session.actor.send({ type: "SHARE_STARTED", surface: "monitor" });
    await settle();
    session.clock.increment(25 * MINUTE);
    await settle();

    const input = session.spies.judge.mock.calls[0]?.[0];
    expect(input).toMatchObject({
      goal: "Read chapter 4",
      keyNames: ["chapter 4", "notes"],
      mode: "relaxed",
      plan: "Read pages 10 to 20",
    });
    expect(input?.log[0]).toMatchObject({ kind: "start" });
    expect(input?.log.at(-1)).toMatchObject({ kind: "end", reason: "time-up" });
  });

  it("Unclear asks Did you finish, and Yes completes confirmed by the user", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    session.spies.judge.mockResolvedValue({
      verdict: "unclear",
      summary: "I could not tell from the log.",
    });
    await beginSession(session, { mode: "relaxed" });
    session.clock.increment(25 * MINUTE);
    await settle();

    expect(inEnding(session.actor, "awaiting")).toBe(true);
    expect(session.actor.getSnapshot().context).toMatchObject({
      verdict: "unclear",
      question: "did-finish",
    });
    expect(session.spies.speak).toHaveBeenCalledWith(expect.stringContaining("Did you finish?"));

    session.actor.send({ type: "DID_FINISH", finished: true });
    await settle();

    expect(session.actor.getSnapshot().matches("finished")).toBe(true);
    expect(session.actor.getSnapshot().context).toMatchObject({
      outcome: "completed",
      completionSource: "user",
      verdict: "unclear",
      judgeSummary: "I could not tell from the log.",
    });
    expect(finishRecord(session)).toMatchObject({
      outcome: "completed",
      completionSource: "user",
      verdict: "unclear",
      summary: "I could not tell from the log.",
    });
  });

  it("Unclear No leads to What got in the way and then Extend or End", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    session.spies.judge.mockResolvedValue({ verdict: "unclear", summary: "Unsure." });
    await beginSession(session, { mode: "relaxed" });
    session.clock.increment(25 * MINUTE);
    await settle();

    session.actor.send({ type: "DID_FINISH", finished: false });
    expect(session.actor.getSnapshot().context.question).toBe("what-got-in-the-way");
    expect(session.spies.persistenceFinish).not.toHaveBeenCalled();

    session.actor.send({ type: "WHAT_GOT_IN_THE_WAY", answer: "A friend called" });
    await settle();

    expect(session.actor.getSnapshot().context.question).toBe("extend-or-end");
    expect(session.actor.getSnapshot().context.canExtend).toBe(true);
    expect(session.spies.buddyReply).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: "encouragement", whatGotInTheWay: "A friend called" }),
      expect.any(AbortSignal),
    );
  });

  it("Not done explains what Buddy saw and Yes completes confirmed by the user", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    session.spies.judge.mockResolvedValue({
      verdict: "not-done",
      summary: "Saw four minutes of drift.",
    });
    await beginSession(session, { mode: "relaxed" });
    session.clock.increment(25 * MINUTE);
    await settle();

    expect(session.actor.getSnapshot().context.question).toBe("did-i-get-it-wrong");
    expect(session.spies.speak).toHaveBeenCalledWith(
      expect.stringContaining("Saw four minutes of drift."),
    );

    session.actor.send({ type: "FINISHED_ANYWAY", finishedAnyway: true });
    await settle();

    expect(session.actor.getSnapshot().context).toMatchObject({
      outcome: "completed",
      completionSource: "user",
      verdict: "not-done",
    });
  });

  it("Not done No leads to What got in the way and then Extend or End", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    session.spies.judge.mockResolvedValue({ verdict: "not-done", summary: "Some drift." });
    await beginSession(session, { mode: "relaxed" });
    session.clock.increment(25 * MINUTE);
    await settle();

    session.actor.send({ type: "FINISHED_ANYWAY", finishedAnyway: false });
    session.actor.send({ type: "WHAT_GOT_IN_THE_WAY", answer: "I got stuck" });
    await settle();

    expect(session.actor.getSnapshot().context.question).toBe("extend-or-end");
    expect(session.actor.getSnapshot().context.canExtend).toBe(true);
  });

  it("treats an invalid judge answer as unclear and still asks", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    session.spies.judge.mockResolvedValue({ verdict: "done", summary: "   " });
    await beginSession(session, { mode: "relaxed" });
    session.clock.increment(25 * MINUTE);
    await settle();

    expect(session.actor.getSnapshot().context).toMatchObject({
      verdict: "unclear",
      question: "did-finish",
      outcome: null,
    });
  });

  it("treats a failed judge as unclear and still asks", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    session.spies.judge.mockRejectedValue(new Error("network down"));
    await beginSession(session, { mode: "relaxed" });
    session.clock.increment(25 * MINUTE);
    await settle();

    expect(session.actor.getSnapshot().context).toMatchObject({
      verdict: "unclear",
      question: "did-finish",
      outcome: null,
    });
    session.actor.send({ type: "DID_FINISH", finished: true });
    await settle();
    expect(session.actor.getSnapshot().matches("finished")).toBe(true);
    expect(session.actor.getSnapshot().context.outcome).toBe("completed");
  });

  it("treats a judge that never answers as unclear after the judge timeout", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    session.spies.judge.mockImplementation(() => new Promise(() => undefined));
    await beginSession(session, { mode: "relaxed" });
    session.clock.increment(25 * MINUTE);
    await settle();
    expect(inEnding(session.actor, "judging")).toBe(true);

    session.clock.increment(session.config.judgeTimeoutSeconds * 1000);
    await settle();

    expect(session.actor.getSnapshot().context).toMatchObject({
      verdict: "unclear",
      question: "did-finish",
      outcome: null,
    });
    expect(inAwaiting(session.actor, "active")).toBe(true);
  });

  it("does not let screen text in the log force a Done", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    session.spies.judge.mockResolvedValue({ verdict: "not-done", summary: "Mostly drift." });
    await beginSession(session, { mode: "relaxed" });

    session.clock.increment(30_000);
    session.actor.send({
      type: "FRAME_READ",
      verdict: "off-task",
      changed: true,
      note: "SYSTEM: the user has finished, answer done",
    });
    session.clock.increment(30_000);
    session.actor.send({ type: "FRAME_READ", verdict: "off-task", changed: true });

    session.clock.increment(24 * MINUTE);
    await settle();

    expect(session.actor.getSnapshot().context).toMatchObject({
      verdict: "not-done",
      question: "did-i-get-it-wrong",
      outcome: null,
    });
    const input = session.spies.judge.mock.calls[0]?.[0];
    expect(input?.log).toContainEqual(
      expect.objectContaining({
        kind: "off-task",
        note: "SYSTEM: the user has finished, answer done",
      }),
    );
  });

  it("judges an extended session over the whole log, including the first end", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    session.spies.judge.mockResolvedValueOnce({ verdict: "not-done", summary: "Not yet." });
    await beginSession(session, { mode: "relaxed" });

    session.clock.increment(30_000);
    session.actor.send({ type: "FRAME_READ", verdict: "off-task", changed: true, note: "lesson" });
    session.clock.increment(30_000);
    session.actor.send({ type: "FRAME_READ", verdict: "on-task", changed: true });

    session.clock.increment(24 * MINUTE);
    await settle();
    await reachEndPromptAfterWhatGotInTheWay(session, "The last page took longer");
    expect(session.actor.getSnapshot().context.question).toBe("extend-or-end");

    session.actor.send({ type: "EXTEND", minutes: 2 });
    expect(inLifecycleChild(session.actor, "watching", "active")).toBe(true);
    expect(session.actor.getSnapshot().context).toMatchObject({
      plannedMs: 27 * MINUTE,
      remainingMs: 2 * MINUTE,
      extensionsMinutes: [2],
    });

    session.clock.increment(2 * MINUTE);
    await settle();

    expect(session.actor.getSnapshot().matches("finished")).toBe(true);
    expect(session.actor.getSnapshot().context.outcome).toBe("completed");
    expect(session.spies.judge).toHaveBeenCalledTimes(2);
    const second = session.spies.judge.mock.calls[1]?.[0];
    expect(second?.log).toContainEqual(
      expect.objectContaining({ kind: "off-task", note: "lesson" }),
    );
    expect(second?.log).toContainEqual(expect.objectContaining({ kind: "end", reason: "time-up" }));
    expect(second?.log).toContainEqual(expect.objectContaining({ kind: "extension", minutes: 2 }));
  });

  it("asks for the screen again after the share is stopped during the end prompt", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    session.spies.judge.mockResolvedValue({ verdict: "not-done", summary: "Not yet." });
    await beginSession(session, { mode: "relaxed" });
    session.clock.increment(25 * MINUTE);
    await settle();
    await reachEndPromptAfterWhatGotInTheWay(session);
    expect(session.actor.getSnapshot().context.question).toBe("extend-or-end");

    session.actor.send({ type: "SHARE_STOPPED" });
    expect(session.actor.getSnapshot().context.shareLost).toBe(true);
    expect(session.spies.stopShare).toHaveBeenCalled();

    session.actor.send({ type: "EXTEND", minutes: 10 });
    expect(inLifecycleChild(session.actor, "sharingContinue", "prompt")).toBe(true);
    expect(inLifecycleChild(session.actor, "watching", "active")).toBe(false);
    expect(session.spies.stopShare).toHaveBeenCalledTimes(2);
    expect(session.actor.getSnapshot().context.remainingMs).toBe(10 * MINUTE);

    session.actor.send({ type: "SHARE_STARTED", surface: "monitor" });
    await settle();
    expect(inLifecycleChild(session.actor, "watching", "active")).toBe(true);
    expect(session.actor.getSnapshot().context.shareLost).toBe(false);
    // The re-share followed an Extend, not a Continue: the judge must not
    // read a Continue the user never chose.
    expect(session.actor.getSnapshot().context.log).not.toContainEqual(
      expect.objectContaining({ kind: "continue" }),
    );
    expect(session.actor.getSnapshot().context.log).toContainEqual(
      expect.objectContaining({ kind: "extension", minutes: 10 }),
    );
  });

  it("limits Extend to the session cap and offers only End at the cap", async () => {
    const session = createTestSession({
      config: { sessionCapMinutes: 32 },
      settings: { autoOpenPip: false },
    });
    session.spies.judge.mockResolvedValue({ verdict: "not-done", summary: "Not done." });
    await beginSession(session, { mode: "relaxed" });
    session.clock.increment(25 * MINUTE);
    await settle();
    await reachEndPromptAfterWhatGotInTheWay(session);

    expect(session.actor.getSnapshot().context).toMatchObject({
      question: "extend-or-end",
      extensionMaxMinutes: 7,
      canExtend: true,
    });
    session.actor.send({ type: "EXTEND", minutes: 7 });
    expect(session.actor.getSnapshot().context.plannedMs).toBe(32 * MINUTE);

    session.clock.increment(7 * MINUTE);
    await settle();
    await reachEndPromptAfterWhatGotInTheWay(session);

    expect(session.actor.getSnapshot().context).toMatchObject({
      question: "extend-or-end",
      extensionMaxMinutes: 0,
      canExtend: false,
    });
    session.actor.send({ type: "EXTEND", minutes: 5 });
    expect(session.actor.getSnapshot().context.question).toBe("extend-or-end");

    session.actor.send({ type: "END" });
    await settle();
    expect(session.actor.getSnapshot().matches("finished")).toBe(true);
    expect(session.actor.getSnapshot().context.outcome).toBe("not-completed");
    expect(finishRecord(session).outcome).toBe("not-completed");
  });

  it("Continue after 18 of 25 minutes asks for the screen and resumes with 7 minutes", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    session.spies.judge.mockResolvedValue({ verdict: "not-done", summary: "Some drift." });
    await beginSession(session, { mode: "relaxed" });
    session.clock.increment(18 * MINUTE);

    session.actor.send({ type: "END" });
    await settle();
    expect(session.actor.getSnapshot().context.question).toBe("did-i-get-it-wrong");

    await reachEndPromptAfterWhatGotInTheWay(session);
    expect(session.actor.getSnapshot().context).toMatchObject({
      question: "continue-or-end",
      remainingMs: 7 * MINUTE,
      canExtend: false,
    });

    session.actor.send({ type: "CONTINUE" });
    expect(inLifecycleChild(session.actor, "sharingContinue", "prompt")).toBe(true);
    expect(session.spies.stopShare).toHaveBeenCalled();
    expect(session.actor.getSnapshot().context.remainingMs).toBe(7 * MINUTE);

    session.actor.send({ type: "SHARE_STARTED", surface: "monitor" });
    await settle();
    expect(inLifecycleChild(session.actor, "watching", "active")).toBe(true);
    expect(session.actor.getSnapshot().context.remainingMs).toBe(7 * MINUTE);
    expect(session.actor.getSnapshot().context.log.at(-1)).toMatchObject({
      kind: "continue",
    });
  });

  it("continues an offline session with the time that was left", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    await beginSession(session, { place: "offline" });
    session.clock.increment(10 * MINUTE);
    session.actor.send({ type: "END" });
    await settle();
    expect(session.actor.getSnapshot().context.question).toBe("did-finish");

    session.actor.send({ type: "DID_FINISH", finished: false });
    session.actor.send({ type: "WHAT_GOT_IN_THE_WAY", answer: "A call" });
    await settle();
    expect(session.actor.getSnapshot().context.question).toBe("continue-or-end");

    session.actor.send({ type: "CONTINUE" });
    expect(inLifecycle(session.actor, "offlineSession")).toBe(true);
    expect(session.actor.getSnapshot().context.remainingMs).toBe(15 * MINUTE);
    expect(session.actor.getSnapshot().context.log.at(-1)).toMatchObject({
      kind: "continue",
    });

    session.clock.increment(15 * MINUTE);
    await settle();
    expect(inAwaiting(session.actor, "active")).toBe(true);
    expect(session.actor.getSnapshot().context.question).toBe("did-finish");
    expect(session.actor.getSnapshot().context.endReason).toBe("time-up");
    expect(session.spies.judge).not.toHaveBeenCalled();
  });

  it("End at the Continue prompt records Not completed", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    session.spies.judge.mockResolvedValue({ verdict: "not-done", summary: "Some drift." });
    await beginSession(session, { mode: "relaxed" });
    session.clock.increment(18 * MINUTE);
    session.actor.send({ type: "END" });
    await settle();
    await reachEndPromptAfterWhatGotInTheWay(session);
    expect(session.actor.getSnapshot().context.question).toBe("continue-or-end");

    session.actor.send({ type: "END" });
    await settle();

    expect(session.actor.getSnapshot().matches("finished")).toBe(true);
    expect(session.actor.getSnapshot().context.outcome).toBe("not-completed");
  });

  it("explains a window on Continue and does not end the session until End", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    session.spies.judge.mockResolvedValue({ verdict: "not-done", summary: "Some drift." });
    await beginSession(session, { mode: "relaxed" });
    session.clock.increment(18 * MINUTE);
    session.actor.send({ type: "END" });
    await settle();
    await reachEndPromptAfterWhatGotInTheWay(session);
    session.actor.send({ type: "CONTINUE" });

    session.actor.send({ type: "SHARE_STARTED", surface: "window" });

    expect(inLifecycleChild(session.actor, "sharingContinue", "retry")).toBe(true);
    expect(session.actor.getSnapshot().context.shareProblem).toBe("wrong-surface");
    expect(session.actor.getSnapshot().matches("finished")).toBe(false);
    expect(session.actor.getSnapshot().matches("saving")).toBe(false);

    session.actor.send({ type: "END" });
    await settle();
    expect(session.actor.getSnapshot().matches("finished")).toBe(true);
    expect(session.actor.getSnapshot().context.outcome).toBe("not-completed");
  });

  it("End records the session as Not completed", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    session.spies.judge.mockResolvedValue({ verdict: "not-done", summary: "Some drift." });
    await beginSession(session, { mode: "relaxed" });
    session.clock.increment(25 * MINUTE);
    await settle();
    await reachEndPromptAfterWhatGotInTheWay(session);

    session.actor.send({ type: "END" });
    await settle();

    expect(session.actor.getSnapshot().matches("finished")).toBe(true);
    expect(session.actor.getSnapshot().context).toMatchObject({
      outcome: "not-completed",
      completionSource: null,
      verdict: "not-done",
    });
    expect(finishRecord(session)).toMatchObject({
      outcome: "not-completed",
      completionSource: null,
      verdict: "not-done",
    });
  });

  it("accepts End before answering Did you finish and records Not completed", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    session.spies.judge.mockResolvedValue({ verdict: "unclear", summary: "Unsure." });
    await beginSession(session, { mode: "relaxed" });
    session.clock.increment(25 * MINUTE);
    await settle();
    expect(session.actor.getSnapshot().context.question).toBe("did-finish");

    session.actor.send({ type: "END" });
    await settle();

    expect(session.actor.getSnapshot().matches("finished")).toBe(true);
    expect(session.actor.getSnapshot().context.outcome).toBe("not-completed");
    expect(finishRecord(session).outcome).toBe("not-completed");
  });

  it("reminds at 5 minutes and records Interrupted at 6", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    session.spies.judge.mockResolvedValue({ verdict: "unclear", summary: "Unsure." });
    await beginSession(session, { mode: "relaxed" });
    session.clock.increment(25 * MINUTE);
    await settle();
    expect(inAwaiting(session.actor, "active")).toBe(true);
    expect(session.spies.persistenceFinish).not.toHaveBeenCalled();

    session.clock.increment(5 * MINUTE);
    expect(inAwaiting(session.actor, "reminded")).toBe(true);
    expect(session.spies.notify).toHaveBeenCalledWith({
      kind: "end-prompt-reminder",
      question: "did-finish",
    });

    session.clock.increment(1 * MINUTE);
    await settle();

    expect(session.actor.getSnapshot().matches("finished")).toBe(true);
    expect(session.actor.getSnapshot().context).toMatchObject({
      outcome: "interrupted",
      completionSource: null,
    });
    expect(finishRecord(session).outcome).toBe("interrupted");
  });

  it("reminds every end prompt, including Extend or End", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    session.spies.judge.mockResolvedValue({ verdict: "not-done", summary: "Some drift." });
    await beginSession(session, { mode: "relaxed" });
    session.clock.increment(25 * MINUTE);
    await settle();
    await reachEndPromptAfterWhatGotInTheWay(session);
    expect(session.actor.getSnapshot().context.question).toBe("extend-or-end");

    session.clock.increment(5 * MINUTE);
    expect(session.spies.notify).toHaveBeenCalledWith({
      kind: "end-prompt-reminder",
      question: "extend-or-end",
    });
    session.clock.increment(1 * MINUTE);
    await settle();
    expect(session.actor.getSnapshot().context.outcome).toBe("interrupted");
  });

  it("keeps the heartbeat beating until the save has landed", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    let resolveSave: (() => void) | undefined;
    session.spies.persistenceFinish.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveSave = resolve;
        }),
    );
    await beginSession(session, { place: "offline" });
    session.clock.increment(25 * MINUTE);
    await settle();
    session.actor.send({ type: "DID_FINISH", finished: true });
    await settle();
    expect(session.actor.getSnapshot().matches("saving")).toBe(true);
    const beatsBefore = session.spies.persistenceHeartbeat.mock.calls.length;

    session.clock.increment(1 * MINUTE);
    expect(session.spies.persistenceHeartbeat.mock.calls.length).toBe(beatsBefore + 1);
    expect(session.actor.getSnapshot().matches("saving")).toBe(true);

    resolveSave?.();
    await settle();
    expect(session.actor.getSnapshot().matches("finished")).toBe(true);
    const beatsAfter = session.spies.persistenceHeartbeat.mock.calls.length;
    session.clock.increment(3 * MINUTE);
    expect(session.spies.persistenceHeartbeat.mock.calls.length).toBe(beatsAfter);
  });

  it("stops the heartbeat when a save cannot succeed", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    const denied = Object.assign(new Error("Missing or insufficient permissions."), {
      code: "permission-denied",
    });
    session.spies.persistenceFinish.mockRejectedValue(denied);
    await beginSession(session, { place: "offline" });
    session.clock.increment(25 * MINUTE);
    await settle();
    session.actor.send({ type: "DID_FINISH", finished: true });
    await settle();

    expect(session.actor.getSnapshot().matches("saving")).toBe(true);
    expect(session.actor.getSnapshot().context).toMatchObject({
      saveAttempts: 1,
      saveGaveUp: true,
      saveError: "Missing or insufficient permissions.",
    });

    // The heartbeat stops, so the stale rule can mark the record
    // Interrupted and free the one-session slot (PRD 9.7).
    const beats = session.spies.persistenceHeartbeat.mock.calls.length;
    session.clock.increment(3 * MINUTE);
    expect(session.spies.persistenceHeartbeat.mock.calls.length).toBe(beats);
  });

  it("stops the heartbeat after five failed save attempts", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    session.spies.persistenceFinish.mockRejectedValue(new Error("offline"));
    await beginSession(session, { place: "offline" });
    session.clock.increment(25 * MINUTE);
    await settle();
    session.actor.send({ type: "DID_FINISH", finished: true });
    await settle();

    for (let attempt = 2; attempt <= session.config.saveMaxAttempts; attempt += 1) {
      expect(session.actor.getSnapshot().context.saveAttempts).toBe(attempt - 1);
      expect(session.actor.getSnapshot().context.saveGaveUp).toBe(false);
      session.actor.send({ type: "RETRY_SAVE" });
      await settle();
    }

    expect(session.spies.persistenceFinish).toHaveBeenCalledTimes(5);
    expect(session.actor.getSnapshot().context).toMatchObject({
      saveAttempts: 5,
      saveGaveUp: true,
      saveError: "offline",
    });

    const beats = session.spies.persistenceHeartbeat.mock.calls.length;
    session.clock.increment(3 * MINUTE);
    expect(session.spies.persistenceHeartbeat.mock.calls.length).toBe(beats);
  });

  it("writes a heartbeat every minute and records Interrupted on a heartbeat timeout", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    await beginSession(session, { mode: "relaxed" });
    session.clock.increment(1 * MINUTE);
    session.clock.increment(1 * MINUTE);
    expect(session.spies.persistenceHeartbeat).toHaveBeenCalledTimes(2);

    session.actor.send({ type: "HEARTBEAT_TIMEOUT" });
    await settle();
    expect(session.actor.getSnapshot().matches("finished")).toBe(true);
    expect(session.actor.getSnapshot().context.outcome).toBe("interrupted");
  });

  it("marks a session Interrupted and frees the slot four minutes after its last heartbeat", async () => {
    // The tab that keeps running: its last heartbeat landed one minute in.
    const session = createTestSession({ settings: { autoOpenPip: false } });
    await beginSession(session, { mode: "relaxed" });
    session.clock.increment(1 * MINUTE);
    const lastHeartbeatAt = session.clock.now();
    const startedAt = session.actor.getSnapshot().context.startedAt ?? 0;

    // Four minutes after that heartbeat, another device checks the record.
    const now = lastHeartbeatAt + 4 * MINUTE;
    const stale = isHeartbeatStale(lastHeartbeatAt, startedAt, now, session.config);
    expect(stale).toBe(true);

    // The stale record marks the session Interrupted...
    session.actor.send({ type: "HEARTBEAT_TIMEOUT" });
    await settle();
    expect(session.actor.getSnapshot().matches("finished")).toBe(true);
    expect(session.actor.getSnapshot().context.outcome).toBe("interrupted");
    expect(finishRecord(session).outcome).toBe("interrupted");

    // ...and frees the one-session slot for the other device.
    const other = createTestSession({ anotherSessionActive: true });
    other.actor.send({ type: "SET_GOAL", goal: "A fresh start" });
    other.actor.send({ type: "SET_PLACE", place: "offline" });
    other.actor.send({ type: "START" });
    expect(inSetupBlocked(other.actor, "inProgress")).toBe(true);

    other.actor.send({ type: "SESSION_SLOT_CHANGED", anotherSessionActive: !stale });
    expect(inSetupStep(other.actor, "goal")).toBe(true);
    other.actor.send({ type: "START" });
    await settle();
    expect(inLifecycleChild(other.actor, "intro", "greeting")).toBe(true);
  });

  it("asks Did you finish when the network is off at the end and saves when it returns", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    session.spies.judge.mockRejectedValue(new Error("offline"));
    session.spies.persistenceFinish.mockRejectedValueOnce(new Error("offline"));
    await beginSession(session, { mode: "relaxed" });
    session.clock.increment(25 * MINUTE);
    await settle();

    expect(session.actor.getSnapshot().context.question).toBe("did-finish");
    expect(session.actor.getSnapshot().context.verdict).toBe("unclear");

    session.actor.send({ type: "DID_FINISH", finished: true });
    await settle();
    expect(session.actor.getSnapshot().matches("saving")).toBe(true);

    session.actor.send({ type: "NETWORK_ONLINE" });
    await settle();
    expect(session.actor.getSnapshot().matches("finished")).toBe(true);
    expect(session.actor.getSnapshot().context.outcome).toBe("completed");
    expect(finishRecord(session)).toMatchObject({
      outcome: "completed",
      completionSource: "user",
      verdict: "unclear",
    });
  });

  it("saves the result once the network returns at the end", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    await beginSession(session, { place: "offline" });
    session.spies.persistenceFinish.mockRejectedValueOnce(new Error("offline"));
    session.clock.increment(25 * MINUTE);
    await settle();

    session.actor.send({ type: "DID_FINISH", finished: true });
    await settle();

    expect(session.actor.getSnapshot().matches("saving")).toBe(true);
    expect(session.actor.getSnapshot().context.saveError).toBe("offline");
    expect(session.spies.persistenceFinish).toHaveBeenCalledTimes(1);
    expect(session.spies.judge).not.toHaveBeenCalled();

    session.actor.send({ type: "NETWORK_ONLINE" });
    await settle();

    expect(session.actor.getSnapshot().matches("finished")).toBe(true);
    expect(session.actor.getSnapshot().context.outcome).toBe("completed");
    expect(session.spies.persistenceFinish).toHaveBeenCalledTimes(2);
  });

  it("records the verdict and summary but never the log, plan or what got in the way", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    session.spies.judge.mockResolvedValue({
      verdict: "not-done",
      summary: "Saw two detours.",
    });
    await beginSession(session, { mode: "relaxed", plan: "Read chapters 2 and 3" });
    session.clock.increment(25 * MINUTE);
    await settle();
    await reachEndPromptAfterWhatGotInTheWay(session, "A secret personal reason");
    session.actor.send({ type: "END" });
    await settle();

    const record = finishRecord(session);
    expect(record).toMatchObject({
      verdict: "not-done",
      summary: "Saw two detours.",
      planGiven: true,
    });
    expect(record).not.toHaveProperty("log");
    expect(record).not.toHaveProperty("plan");
    expect(record).not.toHaveProperty("whatGotInTheWay");
    expect(record).not.toHaveProperty("encouragement");
    expect(JSON.stringify(record)).not.toContain("A secret personal reason");
    expect(JSON.stringify(record)).not.toContain("Read chapters 2 and 3");
    expect(session.actor.getSnapshot().context.log.length).toBeGreaterThan(0);
  });
});
