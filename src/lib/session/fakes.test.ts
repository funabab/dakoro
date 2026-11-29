import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createFakeNotifications,
  createFakePipManager,
  createFakeSpeechSession,
  createFakeTrustedClock,
} from "./fakes";
import type { SpeechSessionHandlers } from "./speech";

afterEach(() => {
  vi.useRealTimers();
});

function handlers() {
  const listening: boolean[] = [];
  const results: string[] = [];
  const errors: string[] = [];
  const session: SpeechSessionHandlers = {
    onListening: (value) => listening.push(value),
    onLevel: () => undefined,
    onResult: (text) => results.push(text),
    onError: (error) => errors.push(error),
  };
  return { session, listening, results, errors };
}

describe("the session fakes", () => {
  it("does not open the Buddy window unless asked, like the real picker", async () => {
    const realistic = createFakePipManager();
    await expect(realistic.open()).resolves.toBe(false);
    expect(realistic.isOpen()).toBe(false);
    expect(realistic.opens).toBe(1);

    const planned = createFakePipManager({ open: [false, true] });
    await expect(planned.open()).resolves.toBe(false);
    expect(planned.isOpen()).toBe(false);
    await expect(planned.open()).resolves.toBe(true);
    expect(planned.isOpen()).toBe(true);
    await expect(planned.open()).resolves.toBe(true);
  });

  it("reports speech unavailable without a settled quality", () => {
    const speech = createFakeSpeechSession();
    const callbacks = handlers();

    speech.start(callbacks.session);
    expect(callbacks.errors).toEqual(["unavailable"]);
    expect(callbacks.listening).toEqual([false]);
    expect(speech.starts).toBe(0);
  });

  it("delivers the final transcript when stop ends the turn", () => {
    const speech = createFakeSpeechSession({ quality: "dictation" });
    const callbacks = handlers();

    speech.start(callbacks.session);
    expect(speech.isListening()).toBe(true);
    speech.say("finish lesson four");
    speech.stop();

    expect(callbacks.listening).toEqual([true, false]);
    expect(callbacks.results).toEqual(["finish lesson four"]);
    expect(speech.results).toEqual(["finish lesson four"]);
    expect(speech.isListening()).toBe(false);
  });

  it("discards the queued transcript on cancel", () => {
    const speech = createFakeSpeechSession({ quality: "command" });
    const callbacks = handlers();

    speech.start(callbacks.session);
    speech.say("never mind");
    speech.cancel();
    expect(callbacks.results).toEqual([]);
    expect(speech.cancels).toBe(1);
  });

  it("advances like the real trusted clock", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000);
    const clock = createFakeTrustedClock();
    expect(clock.isSynced()).toBe(false);
    expect(clock.now()).toBe(1_000);

    vi.setSystemTime(2_500);
    expect(clock.now()).toBe(2_500);

    await clock.sync();
    expect(clock.isSynced()).toBe(true);
    expect(clock.lastSyncedAt()).toBe(2_500);
    clock.setOffset(500);
    expect(clock.now()).toBe(3_000);
  });

  it("records the notifications the machine asks to close", () => {
    const notifications = createFakeNotifications();
    notifications.send({ kind: "nudge", nudge: "idle" });
    notifications.send({ kind: "time-up" });

    notifications.close("nudge");
    expect(notifications.closed).toEqual(["nudge"]);
    notifications.closeAll();
    expect(notifications.closed).toEqual(["nudge", "nudge", "time-up"]);
  });
});
