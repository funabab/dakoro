import { describe, expect, it } from "vitest";
import { createActor, SimulatedClock } from "xstate";
import { createFakeSessionEnvironment } from "#test/session-fakes";
import { beginSession, settle } from "#test/session-harness";
import { DEFAULT_SESSION_CONFIG, DEFAULT_SESSION_SETTINGS } from "./config";
import { createSessionMachine } from "./machine";
import { FALLBACK_REPLIES } from "./messages";
import type { SessionSettings } from "./types";

function deferred() {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function createStreamingSession(hold: Promise<void>) {
  const environment = createFakeSessionEnvironment({
    nano: {
      buddy: "So that's the plan. Share your whole screen and I'll start.",
      stream: {
        chunks: ["So that's the plan. ", "Share your whole screen and I'll start. "],
        holdAfter: 1,
        hold,
      },
    },
    // Manual audio so nothing is heard until the test starts it; the queue
    // itself is what End or a timeout must clear.
    voice: { manual: true },
  });
  const clock = new SimulatedClock();
  const settings: SessionSettings = { ...DEFAULT_SESSION_SETTINGS };
  const actor = createActor(createSessionMachine(environment), {
    clock,
    input: {
      config: DEFAULT_SESSION_CONFIG,
      settings,
      online: true,
      anotherSessionActive: false,
    },
  }).start();
  return { actor, clock, environment, settings };
}

describe("a reply the machine abandons", () => {
  it("stops at callTimeout so only the fallback line is spoken", async () => {
    const hold = deferred();
    const { actor, clock, environment, settings } = createStreamingSession(hold.promise);
    await beginSession({ actor, settings }, { plan: "Read chapter 4" });
    expect(environment.voice.spoken).toEqual(["So that's the plan."]);

    clock.increment(DEFAULT_SESSION_CONFIG.callTimeoutSeconds * 1000);
    await settle();

    expect(actor.getSnapshot().context.buddyReply).toBe(FALLBACK_REPLIES.plan);
    // The first chunk never reached audio, and the queue was cleared before
    // the fallback was added: only the fallback can start now.
    expect(environment.voice.started).toEqual([]);
    expect(environment.captions.getSnapshot()).toEqual({ text: "", live: false });

    // The model finally sends its next chunk. The abandoned reply must not
    // speak it after the fallback.
    hold.resolve();
    await settle();
    expect(environment.voice.spoken).toEqual(["So that's the plan.", FALLBACK_REPLIES.plan]);

    environment.voice.playNext();
    expect(environment.voice.started).toEqual([FALLBACK_REPLIES.plan]);
  });
});
