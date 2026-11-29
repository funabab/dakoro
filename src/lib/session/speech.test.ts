import { afterEach, describe, expect, it, vi } from "vitest";
import type { SpeechQuality } from "~/lib/device/speech";
import {
  createSpeechSession,
  type SpeechRecognitionErrorEventLike,
  type SpeechRecognitionEventLike,
  type SpeechRecognitionLike,
  type SpeechSessionHandlers,
} from "./speech";

class FakeRecognition implements SpeechRecognitionLike {
  lang = "";
  continuous = false;
  interimResults = false;
  maxAlternatives = 0;
  processLocally = false;
  quality?: SpeechQuality;
  onstart: ((event: Event) => void) | null = null;
  onend: ((event: Event) => void) | null = null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null = null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null = null;
  onspeechstart: ((event: Event) => void) | null = null;
  onspeechend: ((event: Event) => void) | null = null;
  onaudiolevel: ((event: { level: number }) => void) | null = null;
  starts = 0;
  stops = 0;
  aborts = 0;

  start(): void {
    this.starts += 1;
    this.onstart?.(new Event("start"));
  }
  stop(): void {
    this.stops += 1;
    this.onend?.(new Event("end"));
  }
  abort(): void {
    this.aborts += 1;
    this.onend?.(new Event("end"));
  }
  result(transcript: string, isFinal: boolean, resultIndex = 0): void {
    const result = { isFinal, length: 1, 0: { transcript } };
    this.onresult?.({ resultIndex, results: { length: 1, 0: result } });
  }
  error(error: string): void {
    this.onerror?.({ error });
  }
  speechStart(): void {
    this.onspeechstart?.(new Event("speechstart"));
  }
  speechEnd(): void {
    this.onspeechend?.(new Event("speechend"));
  }
  level(level: number): void {
    this.onaudiolevel?.({ level });
  }
}

function handlers() {
  return {
    onListening: vi.fn(),
    onLevel: vi.fn(),
    onResult: vi.fn(),
    onError: vi.fn(),
  } satisfies SpeechSessionHandlers;
}

function setup(quality: SpeechQuality | null = "command") {
  const recognition = new FakeRecognition();
  const session = createSpeechSession({
    quality: quality ?? undefined,
    limitSeconds: 30,
    createRecognition: () => recognition,
  });
  return { recognition, session, handlers: handlers() };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("the on-device speech session", () => {
  it("always recognises locally at the quality the device check settled on", () => {
    const { recognition, session, handlers: events } = setup();
    session.start(events);

    expect(recognition.processLocally).toBe(true);
    expect(recognition.lang).toBe("en-US");
    expect(recognition.continuous).toBe(true);
    expect(recognition.interimResults).toBe(true);
    expect(recognition.maxAlternatives).toBe(1);
    expect(recognition.quality).toBe("command");
    expect(recognition.starts).toBe(1);
    expect(events.onListening).toHaveBeenLastCalledWith(true);
    expect(session.isListening()).toBe(true);
  });

  it("sends only the final text, never interim words", () => {
    const { recognition, session, handlers: events } = setup();
    session.start(events);

    recognition.result("finish les", false);
    recognition.result("finish lesson four", true);
    expect(events.onResult).not.toHaveBeenCalled();

    session.stop();
    expect(recognition.stops).toBe(1);
    expect(events.onResult).toHaveBeenCalledWith("finish lesson four");
    expect(events.onListening).toHaveBeenLastCalledWith(false);
    expect(session.isListening()).toBe(false);
  });

  it("ends the turn when Chrome detects the user stopped", () => {
    const { recognition, session, handlers: events } = setup();
    session.start(events);
    recognition.result("hello", true);
    recognition.onend?.(new Event("end"));

    expect(events.onResult).toHaveBeenCalledWith("hello");
  });

  it("stops at the 30 second cap", () => {
    vi.useFakeTimers();
    const { recognition, session, handlers: events } = setup();
    session.start(events);
    recognition.result("half a thought", true);

    vi.advanceTimersByTime(29_999);
    expect(recognition.stops).toBe(0);
    vi.advanceTimersByTime(1);
    expect(recognition.stops).toBe(1);
    expect(events.onResult).toHaveBeenCalledWith("half a thought");
  });

  it("cancels and discards a final result that already arrived", () => {
    const { recognition, session, handlers: events } = setup();
    session.start(events);
    recognition.result("never mind", true);

    session.cancel();
    expect(recognition.aborts).toBe(1);
    expect(events.onResult).not.toHaveBeenCalled();
    expect(events.onListening).toHaveBeenLastCalledWith(false);
  });

  it("reports unavailable when the device has no speech pack", () => {
    const { recognition, session, handlers: events } = setup(null);
    session.start(events);
    expect(recognition.starts).toBe(0);
    expect(events.onError).toHaveBeenCalledWith("unavailable");
    expect(events.onListening).toHaveBeenLastCalledWith(false);
  });

  it("reports a blocked or unsupported microphone without falling back", () => {
    const { recognition, session, handlers: events } = setup();
    session.start(events);
    recognition.error("not-allowed");
    expect(events.onError).toHaveBeenCalledWith("not-allowed");
    expect(events.onListening).toHaveBeenLastCalledWith(false);

    const second = setup();
    second.session.start(second.handlers);
    second.recognition.error("language-not-supported");
    expect(second.handlers.onError).toHaveBeenCalledWith("language-not-supported");
  });

  it("passes listening and level changes, not words, to the UI", () => {
    const { recognition, session, handlers: events } = setup();
    session.start(events);
    recognition.speechStart();
    recognition.level(0.4);
    recognition.speechEnd();

    expect(events.onLevel.mock.calls).toEqual([[1], [0.4], [0]]);
  });
});
