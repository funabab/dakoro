import { afterEach, describe, expect, it, vi } from "vitest";
import { createActor } from "xstate";
import {
  createSessionMachine,
  DEFAULT_SESSION_CONFIG,
  DEFAULT_SESSION_SETTINGS,
} from "~/app/session/machine";
import type { SessionEvent } from "~/app/session/machine/types";
import { createSessionDeps } from "./create-session-deps";
import {
  createFakeJudge,
  createFakeNano,
  createFakePersistence,
  createFakeScreenCapture,
  createFakeSessionEnvironment,
} from "./fakes";

afterEach(() => {
  vi.useRealTimers();
});

const CONFIG = {
  changeCheckIntervalMs: 1000,
  stillFrameIntervalSeconds: 30,
  changeThresholdPercent: 2,
};

async function settle(times = 12): Promise<void> {
  for (let index = 0; index < times; index += 1) await Promise.resolve();
}

describe("createSessionDeps", () => {
  it("wires key names, sharing, models and setup to the machine", async () => {
    vi.useFakeTimers();
    const nano = createFakeNano({ keyNames: '{"keyNames":["lesson 4"]}' });
    const persistence = createFakePersistence();
    const capture = createFakeScreenCapture();
    const judge = createFakeJudge();
    const events: SessionEvent[] = [];
    const environment = createSessionDeps({
      config: CONFIG,
      persistence,
      nano,
      judge,
      screen: capture,
      onEvent: (event) => events.push(event),
    });

    environment.setup.setGoal("finish lesson 4");
    environment.setup.setKeyNames(["old"]);
    expect(environment.setup.get()).toEqual({ goal: "finish lesson 4", keyNames: ["old"] });
    environment.keyNames.prepare("finish lesson 4");
    await vi.advanceTimersByTimeAsync(600);
    expect(events).toContainEqual({
      type: "KEY_NAMES_PREPARED",
      goal: "finish lesson 4",
      keyNames: ["lesson 4"],
    });

    await expect(environment.share.request()).resolves.toEqual({
      kind: "started",
      surface: "monitor",
    });
    capture.emitShareStopped();
    expect(events).toContainEqual({ type: "SHARE_STOPPED" });

    await environment.models.ensureLoaded();
    await expect(environment.models.reload()).resolves.toBe(true);
    expect(nano.loads).toBe(1);
    expect(nano.reloads).toBe(1);
  });

  it("runs a whole session through the machine with fakes", async () => {
    const environment = createFakeSessionEnvironment({
      judge: { verdict: "done", summary: "Finished the lesson." },
    });
    const actor = createActor(createSessionMachine(environment), {
      input: {
        config: DEFAULT_SESSION_CONFIG,
        settings: DEFAULT_SESSION_SETTINGS,
      },
    });
    environment.connect((event) => actor.send(event));
    actor.start();

    actor.send({ type: "SET_GOAL", goal: "finish lesson 4" });
    actor.send({ type: "SET_PLACE", place: "on-screen" });
    actor.send({ type: "SET_DURATION", minutes: 25 });
    actor.send({ type: "SET_MODE", mode: "relaxed" });
    actor.send({ type: "START" });
    await settle();
    actor.send({ type: "SKIP_PLAN" });
    await settle();
    actor.send({ type: "SHARE_STARTED", surface: "monitor" });
    await settle();

    environment.emitFrame("off-task");
    await settle();
    environment.emitFrame("on-task");
    await settle();

    actor.send({ type: "END" });
    await settle(30);

    expect(environment.persistenceRecords.starts).toHaveLength(1);
    expect(environment.persistenceRecords.finishes).toHaveLength(1);
    expect(environment.persistenceRecords.finishes[0]).toMatchObject({
      goal: "finish lesson 4",
      outcome: "completed",
      verdict: "done",
      summary: "Finished the lesson.",
    });
    expect(environment.judgeInputs[0]?.log.some((entry) => entry.kind === "on-task")).toBe(true);
  });
});
