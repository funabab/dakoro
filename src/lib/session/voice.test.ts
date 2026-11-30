import { describe, expect, it, vi } from "vitest";
import { createCaptionStore } from "./captions";
import {
  createSessionVoice,
  type VoiceAudioContextLike,
  type VoiceBufferLike,
  type VoiceModelLike,
  type VoiceSourceLike,
} from "./voice";

class FakeModel implements VoiceModelLike {
  sampleRate = 24_000;
  readonly spoken: string[] = [];
  disposed = 0;
  fail = false;

  async synth(text: string): Promise<Float32Array> {
    if (this.fail) throw new Error("synth failed");
    this.spoken.push(text);
    return new Float32Array([0.1, 0.2, 0.3]);
  }

  dispose(): void {
    this.disposed += 1;
  }
}

class FakeSource implements VoiceSourceLike {
  buffer: VoiceBufferLike | null = null;
  connected = false;
  starts = 0;
  stops = 0;
  onended: (() => void) | null = null;

  connect(): void {
    this.connected = true;
  }
  start(): void {
    this.starts += 1;
  }
  stop(): void {
    this.stops += 1;
  }
  finish(): void {
    this.onended?.();
  }
}

class FakeContext implements VoiceAudioContextLike {
  state = "running";
  destination = "speakers";
  readonly sources: FakeSource[] = [];
  readonly copied: number[] = [];
  closed = 0;

  resume(): Promise<void> {
    this.state = "running";
    return Promise.resolve();
  }
  createBuffer(_channels: number, length: number): VoiceBufferLike {
    const copied = this.copied;
    return {
      copyToChannel(samples) {
        copied.push(samples.length);
      },
      length,
    } as VoiceBufferLike;
  }
  createBufferSource(): VoiceSourceLike {
    const source = new FakeSource();
    this.sources.push(source);
    return source;
  }
  close(): Promise<void> {
    this.closed += 1;
    return Promise.resolve();
  }
}

function setup() {
  const model = new FakeModel();
  const context = new FakeContext();
  const load = vi.fn(async () => model);
  const voice = createSessionVoice({ load, createAudioContext: () => context });
  return { model, context, load, voice };
}

async function settle(): Promise<void> {
  for (let index = 0; index < 8; index += 1) await Promise.resolve();
}

describe("Buddy's session voice", () => {
  it("pre-renders each nudge line once before sharing", async () => {
    const { model, load, voice } = setup();
    await voice.prepareNudgeLines(["Still there?", "Looks like you've drifted.", "Still there?"]);
    expect(load).toHaveBeenCalledTimes(1);
    expect(model.spoken).toEqual(["Still there?", "Looks like you've drifted."]);
    expect(voice.isLoaded()).toBe(true);

    voice.speak("Still there?");
    await settle();
    expect(model.spoken).toHaveLength(2);
  });

  it("speaks one line at a time and never restarts the same line", async () => {
    const { model, context, voice } = setup();
    await voice.prepareNudgeLines(["Still there?"]);

    voice.speak("Still there?");
    await settle();
    voice.speak("Still there?");
    await settle();
    expect(context.sources).toHaveLength(1);
    expect(context.sources[0]?.starts).toBe(1);
    expect(context.copied).toEqual([3]);

    context.sources[0]?.finish();
    voice.speak("Still there?");
    await settle();
    expect(context.sources).toHaveLength(2);
    expect(model.spoken).toHaveLength(1);
  });

  it("queues lines instead of cutting off the one playing", async () => {
    const { context, voice } = setup();
    await voice.prepareNudgeLines(["First line.", "Second line."]);

    voice.speak("First line.");
    await settle();
    voice.speak("Second line.");
    await settle();

    // The second sentence waits for the first; it does not stop it.
    expect(context.sources).toHaveLength(1);
    expect(context.sources[0]?.stops).toBe(0);

    context.sources[0]?.finish();
    await settle();
    expect(context.sources).toHaveLength(2);
    expect(context.sources[1]?.starts).toBe(1);
    expect(context.sources[1]?.stops).toBe(0);
  });

  it("does not queue the same line twice", async () => {
    const { context, voice } = setup();
    await voice.prepareNudgeLines(["Still there?"]);

    voice.speak("Still there?");
    await settle();
    voice.speak("Still there?");
    voice.speak("Still there?");
    await settle();

    expect(context.sources).toHaveLength(1);
    context.sources[0]?.finish();
    await settle();
    expect(context.sources).toHaveLength(1);
  });

  it("settles a dropped duplicate so a waiting caption cannot stick", async () => {
    const { context, voice } = setup();
    const ended: string[] = [];
    voice.onLineEnd((text) => ended.push(text));

    voice.speak("First line.");
    await settle();
    voice.speak("Second line.");
    voice.speak("Second line.");
    expect(ended).toEqual(["Second line."]);

    context.sources[0]?.finish();
    await settle();
    expect(context.sources).toHaveLength(2);
  });

  it("says identical streamed chunks twice when dedupe is off", async () => {
    const { context, model, voice } = setup();
    voice.speak("You've got this.", { dedupe: false });
    await settle();
    voice.speak("You've got this.", { dedupe: false });
    await settle();
    expect(context.sources).toHaveLength(1);

    context.sources[0]?.finish();
    await settle();
    expect(context.sources).toHaveLength(2);
    expect(model.spoken).toEqual(["You've got this.", "You've got this."]);
  });

  it("changes the voice speed by stretching the audio, not by playing it faster (PRD 9.15)", async () => {
    // A second of sound: long enough to be stretched.
    class LongModel extends FakeModel {
      override async synth(text: string): Promise<Float32Array> {
        this.spoken.push(text);
        return Float32Array.from({ length: 24_000 }, (_, index) =>
          Math.sin((2 * Math.PI * 200 * index) / 24_000),
        );
      }
    }
    for (const [rate, length] of [
      [1, 24_000],
      [1.14, Math.round(24_000 / 1.14)],
      [0.88, Math.round(24_000 / 0.88)],
    ] as const) {
      const context = new FakeContext();
      const voice = createSessionVoice({
        load: async () => new LongModel(),
        createAudioContext: () => context,
        rate: () => rate,
      });
      void voice.speak("Still there?");
      await vi.waitFor(() => expect(context.sources).toHaveLength(1));
      // Faster is a shorter buffer and slower a longer one, played as recorded:
      // a playback rate on the source would shift Buddy's pitch.
      expect(context.copied).toEqual([length]);
      expect("playbackRate" in (context.sources[0] ?? {})).toBe(false);
    }
  });

  it("synthesises a line that was not pre-rendered", async () => {
    const { model, context, voice } = setup();
    voice.speak("Well done. You finished your session.");
    await settle();
    expect(model.spoken).toEqual(["Well done. You finished your session."]);
    expect(context.sources).toHaveLength(1);
  });

  it("stays quiet when the voice model fails, and retries on the next line", async () => {
    const { model, voice } = setup();
    model.fail = true;
    await expect(voice.prepareNudgeLines(["Still there?"])).resolves.toBeUndefined();
    voice.speak("Still there?");
    await settle();
    expect(voice.isLoaded()).toBe(true);
    expect(model.disposed).toBe(0);

    model.fail = false;
    voice.speak("Still there?");
    await settle();
    expect(model.spoken).toEqual(["Still there?"]);
  });

  it("unloads the model and context, and loads again for a later line", async () => {
    const { model, context, load, voice } = setup();
    await voice.prepareNudgeLines(["Still there?"]);
    voice.speak("Still there?");
    await settle();
    voice.unload();
    expect(model.disposed).toBe(1);
    expect(context.closed).toBe(1);
    expect(voice.isLoaded()).toBe(false);

    voice.speak("Still there?");
    await settle();
    expect(load).toHaveBeenCalledTimes(2);
    expect(model.spoken).toHaveLength(2);
  });

  it("stops the line and clears the queue without unloading", async () => {
    const { context, voice } = setup();
    voice.speak("First line.");
    await settle();
    voice.speak("Second line.");
    voice.speak("Third line.");
    voice.stop();
    expect(context.sources[0]?.stops).toBe(1);
    expect(voice.isLoaded()).toBe(true);

    // A line after the stop still speaks: only the queue was cleared.
    voice.speak("Fourth line.");
    await settle();
    expect(context.sources).toHaveLength(2);
    expect(context.sources[1]?.starts).toBe(1);
  });

  it("reports each line when its audio starts and ends", async () => {
    const { context, voice } = setup();
    const started: string[] = [];
    const ended: string[] = [];
    voice.onLineStart((text) => started.push(text));
    voice.onLineEnd((text) => ended.push(text));

    voice.speak("First line.");
    await settle();
    expect(started).toEqual(["First line."]);
    expect(ended).toEqual([]);
    context.sources[0]?.finish();
    await settle();
    expect(ended).toEqual(["First line."]);
  });

  it("waits for a one-sentence reply's audio before its caption", async () => {
    const { context, voice } = setup();
    const captions = createCaptionStore();
    voice.onLineStart((line) => captions.playing(line));
    voice.onLineEnd((line) => captions.settled(line));

    // An earlier line is still being spoken when the one-chunk reply arrives.
    voice.speak("Shall we start?");
    await settle();
    captions.begin(true);
    captions.generated("Nice plan.");
    voice.speak("Nice plan.", { dedupe: false });
    captions.finish();
    voice.markSpoken("Nice plan.");

    // The machine speaks the whole reply after it streamed. The words are the
    // same, but the chunk is still queued behind the earlier line: its caption
    // must stay hidden until its own audio starts (PRD 9.9).
    voice.speak("Nice plan.");
    await settle();
    expect(captions.getSnapshot()).toEqual({ text: "", live: true });

    context.sources[0]?.finish();
    await settle();
    expect(captions.getSnapshot()).toEqual({ text: "Nice plan.", live: false });
  });

  it("does not repeat a reply that was already spoken in chunks", async () => {
    const { context, model, voice } = setup();
    voice.speak("Nice plan.");
    await settle();
    context.sources[0]?.finish();
    await settle();
    voice.speak("Go get lesson 4.");
    await settle();
    context.sources[1]?.finish();
    await settle();
    voice.markSpoken("Nice plan. Go get lesson 4.");

    // The machine's whole-line speak after the reply is the same words.
    voice.speak("Nice plan. Go get lesson 4.");
    await settle();
    expect(context.sources).toHaveLength(2);
    expect(model.spoken).toEqual(["Nice plan.", "Go get lesson 4."]);

    // The guard is one-shot: a later new line with the same text is new.
    voice.speak("Nice plan. Go get lesson 4.");
    await settle();
    context.sources[2]?.finish();
    await settle();
    expect(model.spoken).toHaveLength(3);
  });
});
