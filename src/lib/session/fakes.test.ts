import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createFakeNano,
  createFakeNotifications,
  createFakePipManager,
  createFakeSessionEnvironment,
  createFakeSessionVoice,
  createFakeSpeechSession,
  createFakeTrustedClock,
} from "./fakes";
import type { SpeechSessionHandlers } from "./speech";

const PLAN = { kind: "plan", goal: "lesson 4", plan: "read the chapter" } as const;

function deferred() {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function flush(times = 8): Promise<void> {
  for (let index = 0; index < times; index += 1) await Promise.resolve();
}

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

  it("times streamed chunks and holds the reply open", async () => {
    vi.useFakeTimers();
    const hold = deferred();
    const nano = createFakeNano({
      stream: {
        chunks: ["One. ", "Two. "],
        firstChunkMs: 20,
        chunkMs: 10,
        hold: hold.promise,
      },
    });

    const chunks: string[] = [];
    const read = (async () => {
      for await (const chunk of nano.stream({ schema: "buddy", prompt: "hi" })) {
        chunks.push(chunk);
      }
    })();

    await vi.advanceTimersByTimeAsync(19);
    expect(chunks).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(chunks).toEqual(["One. "]);
    await vi.advanceTimersByTimeAsync(10);
    expect(chunks).toEqual(["One. ", "Two. "]);

    let done = false;
    void read.then(() => {
      done = true;
    });
    await flush();
    expect(done).toBe(false);
    hold.resolve();
    await read;
    expect(done).toBe(true);
  });

  it("dedupes a repeated line like the real voice and settles it", () => {
    const voice = createFakeSessionVoice({ manual: true });
    const ended: string[] = [];
    voice.onLineEnd((text) => ended.push(text));

    voice.speak("Still there?");
    voice.speak("Still there?");
    expect(voice.spoken).toEqual(["Still there?"]);
    expect(ended).toEqual(["Still there?"]);

    // A streamed chunk turns dedupe off, so two identical sentences are two.
    voice.speak("You've got this.", { dedupe: false });
    voice.speak("You've got this.", { dedupe: false });
    expect(voice.spoken).toEqual(["Still there?", "You've got this.", "You've got this."]);
  });

  it("keeps a streamed whole behind a busy line from settling early", () => {
    const voice = createFakeSessionVoice({ manual: true });
    const ended: string[] = [];
    voice.onLineEnd((text) => ended.push(text));

    // The earlier line is still queued when the one-chunk reply arrives.
    voice.speak("Shall we start?");
    voice.speak("Nice plan.", { dedupe: false });
    voice.markSpoken("Nice plan.");
    voice.speak("Nice plan.");

    // The whole line is the same words, not a duplicate to settle: the caption
    // must wait for the chunk's audio (PRD 9.9), same as the real voice.
    expect(ended).toEqual([]);
    expect(voice.spoken).toEqual(["Shall we start?", "Nice plan."]);
  });

  it("starts audio before a slow streamed reply finishes", async () => {
    const environment = createFakeSessionEnvironment({
      nano: {
        buddy: "One. Two.",
        stream: { chunks: ["One. ", "Two. "], firstChunkMs: 40, chunkMs: 40 },
      },
    });
    const began = performance.now();
    const reply = environment.buddy.reply(PLAN);
    await vi.waitFor(() => expect(environment.voice.started.length).toBeGreaterThan(0));
    const firstAudio = environment.voice.startedAt[0] ?? 0;
    await reply;
    const finished = performance.now();

    expect(firstAudio - began).toBeLessThan(finished - began);
    expect(environment.voice.started).toEqual(["One.", "Two."]);
    expect(environment.captions.getSnapshot().text).toBe("One. Two.");
  });

  it("stops the streamed reply and its speech together", async () => {
    const hold = deferred();
    const environment = createFakeSessionEnvironment({
      nano: {
        buddy: "One. Two.",
        stream: { chunks: ["One. ", "Two. "], holdAfter: 1, hold: hold.promise },
      },
      voice: { manual: true },
    });

    const reply = environment.buddy.reply(PLAN);
    await flush();
    expect(environment.voice.spoken).toEqual(["One."]);
    environment.voice.playNext();
    expect(environment.voice.started).toEqual(["One."]);
    expect(environment.captions.getSnapshot().text).toBe("One.");

    environment.buddy.cancel();
    environment.voice.stop();
    hold.resolve();
    await expect(reply).rejects.toMatchObject({ name: "AbortError" });

    expect(environment.voice.started).toEqual(["One."]);
    expect(environment.voice.spoken).toEqual(["One."]);
    expect(environment.captions.getSnapshot()).toEqual({ text: "", live: false });
  });
});
