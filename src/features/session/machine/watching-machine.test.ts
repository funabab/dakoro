import { describe, expect, it } from "vitest";
import {
  beginSession,
  createTestSession,
  inAwaiting,
  inLifecycle,
  inLifecycleChild,
  settle,
  type TestSession,
} from "#test/session-harness";
import { NUDGE_LINES } from "./messages";
import type { FrameVerdict } from "./types";

const MINUTE = 60_000;

function frame(session: TestSession, verdict: FrameVerdict, advanceMs = 0, changed = true): void {
  session.clock.increment(advanceMs);
  session.actor.send({ type: "FRAME_READ", verdict, changed });
}

describe("9.6 on-screen sessions", () => {
  it("Relaxed never nudges and keeps the emoji calm, but logs drift and idle", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    await beginSession(session, { mode: "relaxed" });

    for (let i = 0; i < 10; i += 1) frame(session, "off-task", 30_000);

    expect(session.spies.speak).not.toHaveBeenCalled();
    expect(session.spies.notify).not.toHaveBeenCalled();
    expect(session.actor.getSnapshot().context.watch).toMatchObject({
      offTaskNudges: 0,
      nudge: null,
      emoji: "calm",
    });

    session.clock.increment(2 * MINUTE);
    expect(inLifecycleChild(session.actor, "watching", "idle")).toBe(true);
    expect(session.actor.getSnapshot().context.watch.idleNudges).toBe(0);
    expect(session.actor.getSnapshot().context.watch.emoji).toBe("calm");
    expect(session.actor.getSnapshot().context.log.map((entry) => entry.kind)).toContain(
      "idle-start",
    );
  });

  it("Focused nudges once after 2 minutes off task, with one spoken line and one notification", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    await beginSession(session, { mode: "focused" });

    frame(session, "off-task", 0);
    expect(session.actor.getSnapshot().context.watch.emoji).toBe("curious");
    frame(session, "off-task", 30_000);
    expect(session.actor.getSnapshot().context.watch.emoji).toBe("thinking");
    frame(session, "off-task", 30_000);
    frame(session, "off-task", 30_000);
    expect(session.spies.speak).not.toHaveBeenCalled();
    frame(session, "off-task", 30_000);

    expect(session.spies.speak).toHaveBeenCalledTimes(1);
    expect(session.spies.speak).toHaveBeenCalledWith(NUDGE_LINES["off-task"]);
    expect(session.spies.notify).toHaveBeenCalledTimes(1);
    expect(session.spies.notify).toHaveBeenCalledWith({ kind: "nudge", nudge: "off-task" });
    expect(session.actor.getSnapshot().context.watch).toMatchObject({
      offTaskNudges: 1,
      nudge: "off-task",
      emoji: "talking",
    });
  });

  it("Focused 2 minutes on task never nudges", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    await beginSession(session, { mode: "focused" });

    for (let i = 0; i < 4; i += 1) frame(session, "on-task", 30_000);

    expect(session.spies.speak).not.toHaveBeenCalled();
    expect(session.spies.notify).not.toHaveBeenCalled();
    expect(session.actor.getSnapshot().context.watch.offTaskNudges).toBe(0);
  });

  it("an on-task frame clears the nudge text", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    await beginSession(session, { mode: "focused" });
    frame(session, "off-task", 0);
    for (let i = 0; i < 4; i += 1) frame(session, "off-task", 30_000);
    expect(session.actor.getSnapshot().context.watch.nudge).toBe("off-task");

    frame(session, "on-task", 1_000);

    expect(session.actor.getSnapshot().context.watch.nudge).toBeNull();
    expect(session.actor.getSnapshot().context.watch.emoji).toBe("calm");
  });

  it("staying off task another 2 minutes logs a nudge with no new sound or notification", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    await beginSession(session, { mode: "focused" });
    frame(session, "off-task", 0);
    for (let i = 0; i < 4; i += 1) frame(session, "off-task", 30_000);
    expect(session.spies.speak).toHaveBeenCalledTimes(1);

    for (let i = 0; i < 4; i += 1) frame(session, "off-task", 30_000);

    expect(session.spies.speak).toHaveBeenCalledTimes(1);
    expect(session.spies.notify).toHaveBeenCalledTimes(1);
    expect(session.actor.getSnapshot().context.watch.offTaskNudges).toBe(2);
    expect(session.actor.getSnapshot().context.watch.nudge).toBe("off-task");
    expect(session.actor.getSnapshot().context.log.at(-1)).toMatchObject({
      kind: "nudge",
      nudge: "off-task",
      count: 2,
    });
  });

  it("idle after 2 minutes shows Still there, repeats only in the log, and clears on change", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    await beginSession(session, { mode: "focused" });

    session.clock.increment(2 * MINUTE);
    expect(inLifecycleChild(session.actor, "watching", "idle")).toBe(true);
    expect(session.spies.speak).toHaveBeenCalledTimes(1);
    expect(session.spies.speak).toHaveBeenLastCalledWith(NUDGE_LINES.idle);
    expect(session.spies.notify).toHaveBeenCalledWith({ kind: "nudge", nudge: "idle" });
    expect(session.actor.getSnapshot().context.watch).toMatchObject({
      idleNudges: 1,
      nudge: "idle",
      emoji: "talking",
    });

    session.clock.increment(2 * MINUTE);
    expect(session.actor.getSnapshot().context.watch.idleNudges).toBe(2);
    expect(session.spies.speak).toHaveBeenCalledTimes(1);
    expect(session.spies.notify).toHaveBeenCalledTimes(1);

    frame(session, "on-task", 0);
    expect(inLifecycleChild(session.actor, "watching", "active")).toBe(true);
    expect(session.actor.getSnapshot().context.watch.nudge).toBeNull();
    expect(session.actor.getSnapshot().context.watch.emoji).toBe("calm");
    expect(session.actor.getSnapshot().context.log.at(-1)).toMatchObject({
      kind: "idle-end",
    });
  });

  it("Locked in nudges at 5 off-task frames before a minute", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    await beginSession(session, { mode: "locked-in" });

    frame(session, "off-task", 0);
    for (let i = 0; i < 3; i += 1) frame(session, "off-task", 10_000);
    expect(session.spies.speak).not.toHaveBeenCalled();
    frame(session, "off-task", 10_000);

    expect(session.spies.speak).toHaveBeenCalledTimes(1);
    expect(session.actor.getSnapshot().context.watch).toMatchObject({
      offTaskFrames: 5,
      offTaskMs: 40_000,
      offTaskNudges: 1,
    });
  });

  it("Locked in nudges at 1 minute before 5 frames, never on the first frame", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    await beginSession(session, { mode: "locked-in" });

    frame(session, "off-task", 0);
    expect(session.spies.speak).not.toHaveBeenCalled();
    frame(session, "off-task", 25_000);
    frame(session, "off-task", 25_000);
    expect(session.spies.speak).not.toHaveBeenCalled();
    frame(session, "off-task", 10_000);

    expect(session.spies.speak).toHaveBeenCalledTimes(1);
    expect(session.actor.getSnapshot().context.watch).toMatchObject({
      offTaskFrames: 4,
      offTaskNudges: 1,
    });
  });

  it("unsure frames can never cause a nudge", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    await beginSession(session, { mode: "focused" });

    for (let i = 0; i < 10; i += 1) frame(session, "unsure", 30_000);

    expect(session.spies.speak).not.toHaveBeenCalled();
    expect(session.actor.getSnapshot().context.watch.offTaskNudges).toBe(0);
    expect(session.actor.getSnapshot().context.watch.emoji).toBe("calm");
  });

  it("shares the whole screen only and offers Share screen and End again after a window", async () => {
    const session = createTestSession();
    await beginSession(session, { share: null });
    expect(inLifecycleChild(session.actor, "sharingStart", "prompt")).toBe(true);

    session.actor.send({ type: "SHARE_STARTED", surface: "window" });

    expect(inLifecycleChild(session.actor, "sharingStart", "retry")).toBe(true);
    expect(session.actor.getSnapshot().context.shareProblem).toBe("wrong-surface");
    expect(session.actor.getSnapshot().context.sessionId).toBeNull();
    expect(session.spies.stopShare).toHaveBeenCalledOnce();
    expect(session.actor.getSnapshot().matches("finished")).toBe(false);

    session.actor.send({ type: "END" });
    expect(session.actor.getSnapshot().matches("finished")).toBe(true);
    expect(session.actor.getSnapshot().context.outcome).toBe("cancelled");
    expect(session.spies.persistenceFinish).not.toHaveBeenCalled();
  });

  it("rejects a shared tab as well as a window", async () => {
    const session = createTestSession();
    await beginSession(session, { share: null });
    session.actor.send({ type: "SHARE_STARTED", surface: "tab" });
    expect(inLifecycleChild(session.actor, "sharingStart", "retry")).toBe(true);
    expect(session.actor.getSnapshot().context.shareProblem).toBe("wrong-surface");
    expect(session.actor.getSnapshot().context.sessionId).toBeNull();
  });

  it("explains the whole-screen need after cancelling Chrome's share prompt", async () => {
    const session = createTestSession();
    await beginSession(session, { share: "cancel" });
    expect(inLifecycleChild(session.actor, "sharingStart", "retry")).toBe(true);
    expect(session.actor.getSnapshot().context.shareProblem).toBe("cancelled");
    expect(session.actor.getSnapshot().context.sessionId).toBeNull();
    expect(session.actor.getSnapshot().matches("finished")).toBe(false);
  });

  it("stopping the share mid-session ends early and offers Continue", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    session.spies.judge.mockResolvedValue({ verdict: "not-done", summary: "Some drift." });
    await beginSession(session, { mode: "relaxed" });
    session.clock.increment(10 * MINUTE);

    session.actor.send({ type: "SHARE_STOPPED" });
    await settle();

    expect(session.actor.getSnapshot().context.endReason).toBe("stopped-sharing");
    expect(session.actor.getSnapshot().context.remainingMs).toBe(15 * MINUTE);
    expect(inAwaiting(session.actor, "active")).toBe(true);
    expect(session.actor.getSnapshot().context.question).toBe("did-i-get-it-wrong");

    session.actor.send({ type: "FINISHED_ANYWAY", finishedAnyway: false });
    session.actor.send({ type: "WHAT_GOT_IN_THE_WAY", answer: "A call" });
    await settle();
    expect(session.actor.getSnapshot().context.question).toBe("continue-or-end");
    expect(session.actor.getSnapshot().context.canExtend).toBe(false);
  });

  it("pauses reading on a lost model, ignores frames, and resumes after a reload", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    await beginSession(session, { mode: "focused" });

    session.actor.send({ type: "MODEL_LOST", reason: "Nano unavailable" });
    expect(inLifecycleChild(session.actor, "watching", "issue")).toBe(true);
    expect(session.spies.screenPause).toHaveBeenCalledOnce();
    expect(session.spies.reloadModel).toHaveBeenCalledOnce();

    frame(session, "off-task", 10_000);
    expect(session.actor.getSnapshot().context.watch.offTaskFrames).toBe(0);
    expect(session.spies.speak).not.toHaveBeenCalled();

    await settle();
    expect(inLifecycleChild(session.actor, "watching", "active")).toBe(true);
    expect(session.spies.screenResume).toHaveBeenCalledOnce();
    expect(session.spies.persistenceFinish).not.toHaveBeenCalled();
  });

  it("records a technical issue when the model reload hangs", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    session.spies.reloadModel.mockImplementation(() => new Promise(() => undefined));
    await beginSession(session, { mode: "focused" });

    session.actor.send({ type: "MODEL_LOST", reason: "Nano unavailable" });
    expect(inLifecycleChild(session.actor, "watching", "issue")).toBe(true);
    session.clock.increment(session.config.callTimeoutSeconds * 1000);
    await settle();

    expect(session.actor.getSnapshot().matches("finished")).toBe(true);
    expect(session.actor.getSnapshot().context).toMatchObject({
      outcome: "technical-issue",
      technicalIssue: "Nano unavailable, reload failed",
    });
  });

  it("records a technical issue when the model reload fails", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    session.spies.reloadModel.mockResolvedValueOnce(false);
    await beginSession(session, { mode: "focused" });

    session.actor.send({ type: "MODEL_LOST", reason: "Nano unavailable" });
    await settle();

    expect(session.actor.getSnapshot().matches("finished")).toBe(true);
    expect(session.actor.getSnapshot().context).toMatchObject({
      outcome: "technical-issue",
      technicalIssue: "Nano unavailable, reload failed",
    });
    expect(session.spies.persistenceFinish.mock.calls[0]?.[0]).toMatchObject({
      outcome: "technical-issue",
      technicalIssue: "Nano unavailable, reload failed",
    });
    expect(session.spies.notify).not.toHaveBeenCalledWith(
      expect.objectContaining({ kind: "time-up" }),
    );
  });

  it("End is always available while watching and keeps the time that was left", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    session.spies.judge.mockResolvedValue({ verdict: "not-done", summary: "Some drift." });
    await beginSession(session, { mode: "relaxed" });
    session.clock.increment(5 * MINUTE);

    session.actor.send({ type: "END" });
    await settle();

    expect(session.actor.getSnapshot().context.endReason).toBe("ended-early");
    expect(session.actor.getSnapshot().context.remainingMs).toBe(20 * MINUTE);
    expect(inAwaiting(session.actor, "active")).toBe(true);
  });

  it("does not speak nudges when Buddy speaks aloud is off", async () => {
    const session = createTestSession({
      settings: { autoOpenPip: false, speaksAloud: false },
    });
    await beginSession(session, { mode: "focused" });
    frame(session, "off-task", 0);
    for (let i = 0; i < 4; i += 1) frame(session, "off-task", 30_000);
    expect(session.spies.speak).not.toHaveBeenCalled();
    expect(session.spies.notify).toHaveBeenCalledWith({ kind: "nudge", nudge: "off-task" });
  });

  it("sends no nudge notification while the Buddy window is open", async () => {
    const session = createTestSession();
    await beginSession(session, { mode: "focused" });
    await settle();
    expect(session.actor.getSnapshot().context.attention.pipOpen).toBe(true);

    frame(session, "off-task", 0);
    for (let i = 0; i < 4; i += 1) frame(session, "off-task", 30_000);

    expect(session.spies.speak).toHaveBeenCalledTimes(1);
    expect(session.spies.notify).not.toHaveBeenCalled();
  });

  it("unwatches only after the last screen read has settled", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    await beginSession(session, { mode: "relaxed" });
    session.clock.increment(25 * MINUTE);
    await settle();

    expect(session.spies.screenUnwatch).toHaveBeenCalledOnce();
    expect(inLifecycle(session.actor, "watching")).toBe(false);
    expect(() =>
      session.emitScreen({ type: "FRAME_READ", verdict: "off-task", changed: true }),
    ).toThrow("The screen watcher is not running");
    expect(session.actor.getSnapshot().context.watch.offTaskFrames).toBe(0);
  });

  it("prepares the nudge lines before sharing starts", async () => {
    const session = createTestSession();
    await beginSession(session, { mode: "focused", share: null });

    expect(session.spies.prepareNudgeLines).toHaveBeenCalledWith([
      NUDGE_LINES["off-task"],
      NUDGE_LINES.idle,
    ]);
    expect(session.spies.screenWatch).not.toHaveBeenCalled();
  });

  it("unwatches when the machine is stopped", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    await beginSession(session, { mode: "relaxed" });
    expect(session.spies.screenWatch).toHaveBeenCalledOnce();
    expect(session.spies.screenUnwatch).not.toHaveBeenCalled();

    session.actor.stop();

    expect(session.spies.screenUnwatch).toHaveBeenCalledOnce();
  });

  it("accepts frame readings and model loss from the injected screen watcher", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    await beginSession(session, { mode: "relaxed" });
    expect(session.spies.screenWatch).toHaveBeenCalledOnce();

    session.emitScreen({ type: "FRAME_READ", verdict: "off-task", changed: true });
    expect(session.actor.getSnapshot().context.watch.offTaskFrames).toBe(1);

    session.emitScreen({ type: "MODEL_LOST", reason: "Nano went away" });
    expect(inLifecycleChild(session.actor, "watching", "issue")).toBe(true);
  });

  it("hands its own goal and key names to the screen watcher", async () => {
    const session = createTestSession({ settings: { autoOpenPip: false } });
    await beginSession(session, {
      mode: "relaxed",
      goal: "Finish lesson 4",
      keyNames: ["lesson 4", "flashcards"],
    });

    expect(session.spies.screenWatch).toHaveBeenCalledWith(expect.any(Function), {
      goal: "Finish lesson 4",
      keyNames: ["lesson 4", "flashcards"],
    });
  });

  it("keeps the session running when an injected side effect fails", async () => {
    const session = createTestSession();
    session.spies.prepareNudgeLines.mockRejectedValueOnce(new Error("voice model"));
    session.spies.persistenceHeartbeat.mockRejectedValueOnce(new Error("firestore"));
    session.spies.pipOpen.mockRejectedValueOnce(new Error("picture-in-picture"));

    await beginSession(session, { mode: "relaxed" });
    expect(inLifecycleChild(session.actor, "watching", "active")).toBe(true);

    session.clock.increment(MINUTE);
    session.clock.increment(MINUTE);
    expect(inLifecycle(session.actor, "watching")).toBe(true);

    session.spies.pipOpen.mockRejectedValueOnce(new Error("picture-in-picture"));
    session.actor.send({ type: "OPEN_BUDDY_WINDOW" });
    await settle();
    expect(inLifecycle(session.actor, "watching")).toBe(true);
    expect(session.actor.getSnapshot().context.attention.pipOpen).toBe(false);
  });
});
