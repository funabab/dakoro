import { describe, expect, it } from "vitest";
import { createActor } from "xstate";
import { beginSession, createFakeSessionDeps, inLifecycle, settle } from "#test/session-harness";
import { DEFAULT_SESSION_CONFIG, DEFAULT_SESSION_SETTINGS } from "./config";
import { createSessionMachine } from "./machine";

const MINUTE = 60_000;

/** A clock that records every delay instead of running it, so a test can fire it. */
function recordingClock() {
  let nextId = 1;
  let time = 0;
  const timers = new Map<number, { delayMs: number; callback: () => void }>();

  return {
    get now() {
      return time;
    },
    setTimeout(callback: () => void, delayMs: number) {
      const id = nextId++;
      timers.set(id, { delayMs, callback });
      return id;
    },
    clearTimeout(id: number) {
      timers.delete(id);
    },
    delays(): number[] {
      return [...timers.values()].map((timer) => timer.delayMs);
    },
    fire(delayMs: number) {
      for (const [id, timer] of [...timers]) {
        if (timer.delayMs !== delayMs) continue;
        timers.delete(id);
        time += delayMs;
        timer.callback();
      }
    },
  };
}

describe("the session machine's delays", () => {
  it("registers its timers on the injected clock and time-up still ends it", async () => {
    const clock = recordingClock();
    const fake = createFakeSessionDeps(() => clock.now);
    const actor = createActor(createSessionMachine(fake.deps), {
      clock,
      input: {
        config: DEFAULT_SESSION_CONFIG,
        settings: { ...DEFAULT_SESSION_SETTINGS, defaultDurationMinutes: 25 },
      },
    });
    actor.start();

    await beginSession(
      { actor, settings: { ...DEFAULT_SESSION_SETTINGS, defaultDurationMinutes: 25 } },
      { place: "offline", minutes: 25 },
    );

    expect(clock.delays()).toContain(DEFAULT_SESSION_CONFIG.heartbeatSeconds * 1000);
    expect(clock.delays()).toContain(25 * MINUTE);

    clock.fire(DEFAULT_SESSION_CONFIG.heartbeatSeconds * 1000);
    await settle();
    expect(fake.spies.persistenceHeartbeat).toHaveBeenCalledOnce();

    clock.fire(25 * MINUTE);
    await settle();

    expect(inLifecycle(actor, "ending")).toBe(true);
  });
});
