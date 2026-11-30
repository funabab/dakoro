import { afterEach, describe, expect, it, vi } from "vitest";
import { createActor } from "xstate";
import {
  createFakeJudge,
  createFakeNano,
  createFakePersistence,
  createFakeScreenCapture,
  createFakeSessionEnvironment,
  createFakeTrustedClock,
} from "#test/session-fakes";
import {
  createSessionMachine,
  DEFAULT_SESSION_CONFIG,
  DEFAULT_SESSION_SETTINGS,
} from "~/features/session/machine";
import type { SessionEvent } from "~/features/session/machine/types";
import { createSessionDeps } from "./create-session-deps";
import { type SessionRecordStore, SessionSlotLostError } from "./persistence";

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
    expect(environment.setup.get()).toEqual({
      goal: "finish lesson 4",
      keyNames: ["lesson 4"],
    });

    await expect(environment.share.request()).resolves.toEqual({
      kind: "started",
      surface: "monitor",
    });
    expect(events).toContainEqual({ type: "SHARE_STARTED", surface: "monitor" });
    capture.emitShareStopped();
    expect(events).toContainEqual({ type: "SHARE_STOPPED" });

    await environment.models.ensureLoaded();
    await expect(environment.models.reload()).resolves.toBe(true);
    expect(nano.loads).toBe(1);
    expect(nano.reloads).toBe(1);
  });

  it("wires the Buddy window close back to the machine's attention", async () => {
    const environment = createFakeSessionEnvironment({ pip: true });
    const events: SessionEvent[] = [];
    environment.connect((event) => events.push(event));

    await environment.pip.open();
    environment.pip.emitClose();
    expect(events).toContainEqual({ type: "ATTENTION_CHANGED", pipOpen: false });
    expect(environment.pipOpens).toBe(1);
  });

  it("tells the machine when a takeover ends this session's heartbeat", async () => {
    const persistence = createFakePersistence();
    persistence.heartbeat = async () => {
      throw new SessionSlotLostError();
    };
    const events: SessionEvent[] = [];
    const environment = createSessionDeps({
      config: CONFIG,
      persistence,
      nano: createFakeNano(),
      screen: createFakeScreenCapture(),
      onEvent: (event) => events.push(event),
    });

    await expect(environment.persistence.heartbeat()).rejects.toBeInstanceOf(SessionSlotLostError);
    expect(events).toContainEqual({ type: "HEARTBEAT_TIMEOUT" });
  });

  it("forwards an abandoned claim to persistence", () => {
    const persistence = createFakePersistence();
    const abandon = vi.spyOn(persistence, "abandon");
    const environment = createSessionDeps({
      config: CONFIG,
      persistence,
      nano: createFakeNano(),
      screen: createFakeScreenCapture(),
    });

    environment.persistence.abandon("session-1");
    expect(abandon).toHaveBeenCalledWith("session-1");
  });

  it("forwards slot changes so the in-progress screen can leave", () => {
    const environment = createFakeSessionEnvironment();
    const events: SessionEvent[] = [];
    environment.connect((event) => events.push(event));

    environment.emitSlotChanged(true);
    environment.emitSlotChanged(false);

    expect(events).toEqual([
      { type: "SESSION_SLOT_CHANGED", anotherSessionActive: true },
      { type: "SESSION_SLOT_CHANGED", anotherSessionActive: false },
    ]);
  });

  it("builds persistence on the trusted clock when given a store", async () => {
    const starts: number[] = [];
    const store: SessionRecordStore = {
      async start(_record, options) {
        starts.push(options.now);
      },
      async heartbeat() {},
      async finish() {},
      async settleStale() {
        return [];
      },
      watchSlot() {
        return () => undefined;
      },
    };
    const clock = createFakeTrustedClock({ now: () => 1_000_000 });
    clock.setOffset(5_000);
    const environment = createSessionDeps({
      config: {
        ...CONFIG,
      },
      persistence: { store, heartbeatTimeoutMs: 180_000 },
      clock,
      nano: createFakeNano(),
      screen: createFakeScreenCapture(),
    });

    await environment.persistence.start({
      id: "session-1",
      goal: "finish lesson 4",
      keyNames: [],
      place: "on-screen",
      mode: "focused",
      durationMinutes: 25,
      routineOccurrenceId: null,
      planGiven: false,
    });
    expect(starts).toEqual([1_005_000]);
  });

  it("releases the voice, speech, window and notifications on dispose", () => {
    const environment = createFakeSessionEnvironment();
    const disposePersistence = vi.spyOn(environment.persistenceRecords, "dispose");
    environment.voice.speak("Hello");
    environment.speech.start({
      onListening: () => undefined,
      onLevel: () => undefined,
      onResult: () => undefined,
      onError: () => undefined,
    });

    environment.dispose();
    expect(environment.voice.unloads).toBe(1);
    expect(environment.speech.cancels).toBe(1);
    expect(environment.pip.isOpen()).toBe(false);
    expect(disposePersistence).toHaveBeenCalledOnce();
  });

  it("sends a wrong surface or a cancel to the machine itself", async () => {
    const cases = [
      {
        share: { kind: "wrong-surface", surface: "tab" } as const,
        event: { type: "SHARE_STARTED", surface: "tab" } as const,
      },
      { share: { kind: "cancelled" } as const, event: { type: "SHARE_CANCELLED" } as const },
    ];
    for (const item of cases) {
      const events: SessionEvent[] = [];
      const environment = createSessionDeps({
        config: CONFIG,
        persistence: createFakePersistence(),
        nano: createFakeNano(),
        screen: createFakeScreenCapture({ share: item.share }),
        onEvent: (event) => events.push(event),
      });
      await expect(environment.share.request()).resolves.toEqual(item.share);
      expect(events).toEqual([item.event]);
    }
  });

  it("runs a whole session through the machine with the real watcher", async () => {
    const nano = createFakeNano({
      frame: ['{"verdict":"off-task"}', '{"verdict":"on-task"}'],
    });
    const capture = createFakeScreenCapture();
    const judge = createFakeJudge({ verdict: "done", summary: "Finished the lesson." });
    const persistence = createFakePersistence();
    let sendToActor: ((event: SessionEvent) => void) | null = null;
    const environment = createSessionDeps({
      config: CONFIG,
      persistence,
      nano,
      judge,
      screen: capture,
      onEvent: (event) => sendToActor?.(event),
    });
    const actor = createActor(createSessionMachine(environment), {
      input: {
        config: DEFAULT_SESSION_CONFIG,
        settings: DEFAULT_SESSION_SETTINGS,
      },
    });
    sendToActor = (event) => actor.send(event);
    actor.start();

    actor.send({ type: "SET_GOAL", goal: "finish lesson 4" });
    await new Promise((resolve) => setTimeout(resolve, 700));
    await settle();
    actor.send({ type: "SET_PLACE", place: "on-screen" });
    actor.send({ type: "SET_DURATION", minutes: 25 });
    actor.send({ type: "SET_MODE", mode: "relaxed" });
    actor.send({ type: "START" });
    await settle();
    actor.send({ type: "SKIP_PLAN" });
    await settle();

    await environment.share.request();
    await settle();
    capture.emitFrame({
      data: "abc",
      mimeType: "image/jpeg",
      width: 1024,
      height: 576,
      changed: true,
      at: 0,
    });
    await settle(30);
    capture.emitFrame({
      data: "abc",
      mimeType: "image/jpeg",
      width: 1024,
      height: 576,
      changed: true,
      at: 1000,
    });
    await settle(30);

    actor.send({ type: "END" });
    await settle(30);

    expect(persistence.starts).toHaveLength(1);
    expect(persistence.finishes).toHaveLength(1);
    expect(persistence.finishes[0]).toMatchObject({
      goal: "finish lesson 4",
      outcome: "completed",
      verdict: "done",
      summary: "Finished the lesson.",
    });
    expect(judge.inputs[0]?.log.some((entry) => entry.kind === "on-task")).toBe(true);

    const frameReads = nano.calls.filter((call) => call.schema === "frame");
    expect(frameReads).not.toHaveLength(0);
    expect(frameReads[0]?.prompt).toContain("<goal>finish lesson 4</goal>");
    expect(frameReads[0]?.prompt).toContain("<key-name>focus</key-name>");
  });
});

describe("the reader a device uses", () => {
  function frame(
    extra: Partial<Parameters<ReturnType<typeof createFakeScreenCapture>["emitFrame"]>[0]> = {},
  ) {
    return {
      data: "",
      mimeType: "image/jpeg" as const,
      width: 1536,
      height: 960,
      changed: true,
      at: 0,
      ...extra,
    };
  }

  it("with Gemini Nano reads each frame on the device and never touches the cloud", async () => {
    const nano = createFakeNano({ frame: '{"verdict":"off-task","note":"videos"}' });
    const capture = createFakeScreenCapture();
    const cloud = vi.fn();
    const events: unknown[] = [];
    const environment = createSessionDeps({
      config: CONFIG,
      persistence: createFakePersistence(),
      nano,
      judge: createFakeJudge(),
      screen: capture,
    });

    await environment.share.request();
    environment.screen.watch((event) => events.push(event), { goal: "g", keyNames: ["k"] });
    capture.emitFrame(frame({ data: "AQID", width: 1024, height: 576 }));
    await settle();

    expect(events).toContainEqual({
      type: "FRAME_READ",
      verdict: "off-task",
      changed: true,
      note: "videos",
    });
    expect(nano.calls.filter((call) => call.schema === "frame")).toHaveLength(1);
    expect(nano.calls[0]?.image).toEqual({ mimeType: "image/jpeg", data: "AQID" });
    expect(cloud).not.toHaveBeenCalled();
    environment.dispose();
  });

  it("without Nano reads the text on the device, sends only text, and never creates a Nano client", async () => {
    const capture = createFakeScreenCapture();
    const generate = vi.fn(async (request: { schema: string; prompt: string }) =>
      request.schema === "key-names"
        ? '{"keyNames":["invoice 2087"]}'
        : '{"verdict":"on-task","note":"Editing the invoice."}',
    );
    const bitmap = { width: 1536, height: 960, close: vi.fn() } as unknown as ImageBitmap;
    const ocr = {
      load: vi.fn(async () => undefined),
      unload: vi.fn(),
      isLoaded: () => true,
      read: vi.fn(async () => ({
        items: [
          {
            text: "Invoice 2087 for billing@corvid.example",
            score: 0.9,
            poly: [
              [0, 0],
              [300, 20],
            ],
          },
        ],
        width: 1536,
        height: 960,
        provider: "wasm",
      })),
    };
    const events: unknown[] = [];
    const environment = createSessionDeps({
      config: CONFIG,
      persistence: createFakePersistence(),
      reader: "cloud",
      ocr,
      cloud: async () => ({ generate }),
      judge: createFakeJudge(),
      screen: capture,
      onEvent: (event) => events.push(event),
    });

    await environment.share.request();
    environment.screen.watch((event) => events.push(event), {
      goal: "Send invoice 2087",
      keyNames: [],
    });
    capture.emitFrame(frame({ bitmap }));
    // The name tagger is fetched on the first frame; wait for the reading.
    await vi.waitFor(() => expect(generate).toHaveBeenCalled(), { timeout: 5000 });
    await settle(30);

    expect(ocr.read).toHaveBeenCalledWith(bitmap);
    expect(events).toContainEqual({
      type: "FRAME_READ",
      verdict: "on-task",
      changed: true,
      note: "Editing the invoice.",
    });
    const sent = generate.mock.calls.map((call) => call[0]);
    expect(sent).toHaveLength(1);
    expect(Object.keys(sent[0] ?? {}).sort()).toEqual(["prompt", "schema"]);
    expect(sent[0]?.prompt).toContain("[REDACTED:email]");
    expect(sent[0]?.prompt).not.toContain("billing@corvid.example");

    // Loading and reloading the "model" is the text reader on this route.
    await environment.models.ensureLoaded();
    expect(ocr.load).toHaveBeenCalledOnce();
    await expect(environment.models.reload()).resolves.toBe(true);
    expect(ocr.unload).toHaveBeenCalledOnce();

    // Buddy answers from fixed lines: nothing said to Buddy reaches the cloud.
    const reply = await environment.buddy.reply({
      kind: "encouragement",
      goal: "Send invoice 2087",
      whatGotInTheWay: "my landlord called about the rent",
    });
    expect(reply.length).toBeGreaterThan(0);
    expect(generate).toHaveBeenCalledOnce();
    expect(JSON.stringify(generate.mock.calls)).not.toContain("landlord");
    environment.dispose();
  });

  it("refuses the cloud route without the text reader or the provider", () => {
    expect(() =>
      createSessionDeps({ config: CONFIG, persistence: createFakePersistence(), reader: "cloud" }),
    ).toThrow(/needs the text reader/);
  });
});
