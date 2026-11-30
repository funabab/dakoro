import type { SessionEnvironment } from "~/lib/session/create-session-deps";
import {
  createFakeSessionEnvironment,
  type FakeSessionEnvironment,
  type FakeSessionOptions,
} from "~/lib/session/fakes";
import type { FrameVerdict, SessionConfig } from "./machine/types";
import type { SessionSetup } from "./types";

/**
 * Development and Playwright scenarios for the session screen, selected
 * with `?fakeSession=` on /app/session (or any setup screen that hands a
 * session over). They run the whole machine against the session fakes,
 * never a real screen, model or Firestore record. `import.meta.env.DEV`
 * is false in a production build, so the switch and its fakes are not
 * reachable there.
 */
export const FAKE_SESSION_SCENARIOS = [
  "default",
  "streaming",
  "streaming-end",
  "pip",
  "in-progress",
  "notify-off",
  "wrong-surface",
  "cancelled",
  "no-voice",
  "loading",
] as const;

export type FakeSessionScenario = (typeof FAKE_SESSION_SCENARIOS)[number];

export function isFakeSessionScenario(value: string): value is FakeSessionScenario {
  return (FAKE_SESSION_SCENARIOS as readonly string[]).includes(value);
}

/** Reads `?fakeSession=` from a query string (`?…` or `…`). */
export function fakeSessionScenarioFromSearch(search: string): FakeSessionScenario | null {
  const value = new URLSearchParams(search).get("fakeSession");
  return value && isFakeSessionScenario(value) ? value : null;
}

/**
 * The timings the fake scenarios use. The off-task nudge threshold is one
 * second instead of two minutes, so a browser test can watch a real nudge
 * appear; the idle threshold stays long because a one-second idle would
 * keep interrupting the off-task sequence. Everything else is short but
 * never zero. This is the "fake clock" for the screen tests: the machine
 * and the fake adapters share the wall clock, and the threshold is
 * compressed instead of frozen.
 */
export function fakeSessionConfig(config: SessionConfig): SessionConfig {
  return {
    ...config,
    idleNudgeSeconds: Math.max(config.idleNudgeSeconds, 120),
    focusedOffTaskSeconds: 1,
    lockedInOffTaskSeconds: 1,
    endPromptReminderSeconds: 30,
    endPromptInterruptSeconds: 30,
    callTimeoutSeconds: 5,
    judgeTimeoutSeconds: 5,
  };
}

export interface FakeSessionRun {
  environment: FakeSessionEnvironment;
  config: SessionConfig;
  /** Another session already holds the slot on the first render. */
  anotherSessionActive: boolean;
  /** Forces the loading state, which the model store does not reach yet. */
  modelLoading: boolean;
  notifyOff: boolean;
  /** Lets the streaming-end scenario send the chunk it was holding. */
  releaseStream: (() => void) | null;
}

function environmentOptions(
  scenario: FakeSessionScenario,
  setup: SessionSetup,
  streamHold?: Promise<void>,
): FakeSessionOptions {
  const names = setup.keyNames.length > 0 ? setup.keyNames : ["focus"];
  const options: FakeSessionOptions = {
    nano: {
      keyNames: JSON.stringify({ keyNames: names }),
      buddy:
        setup.where === "offline"
          ? "Good plan. Press Start when you're ready."
          : "So that's the plan. Share your whole screen and I'll start.",
    },
    pip: scenario === "pip",
    speechQuality: scenario === "no-voice" ? undefined : "command",
    notifications: scenario === "notify-off" ? "default" : "granted",
  };
  if (scenario === "wrong-surface") options.share = { kind: "wrong-surface", surface: "tab" };
  if (scenario === "cancelled") options.share = { kind: "cancelled" };
  if (scenario === "streaming") {
    // Audio waits for the test's playNext so the caption can be checked
    // between the two sentences (PRD 9.9), while the text is already done.
    options.nano = {
      keyNames: JSON.stringify({ keyNames: names }),
      buddy: "So that's the plan. Share your whole screen and I'll start.",
      stream: { chunks: ["So that's the plan. ", "Share your whole screen and I'll start. "] },
    };
    options.voice = { manual: true };
  }
  if (scenario === "streaming-end") {
    // The second sentence waits at a hold after the first, so End lands while
    // the model is still writing (PRD 9.9); the test releases the hold to see
    // whether the abandoned stream still delivers it. Audio waits for
    // playNext so the queue can be checked after End.
    options.nano = {
      keyNames: JSON.stringify({ keyNames: names }),
      buddy: "So that's the plan. Share your whole screen and I'll start.",
      stream: {
        chunks: ["So that's the plan. ", "Share your whole screen and I'll start. "],
        holdAfter: 1,
        hold: streamHold,
      },
    };
    options.voice = { manual: true };
  }
  return options;
}

/** The fake environment and the scenario's input for one session. */
export function createFakeSessionRun(
  scenario: FakeSessionScenario,
  setup: SessionSetup,
  config: SessionConfig,
): FakeSessionRun {
  let releaseStream: (() => void) | null = null;
  let streamHold: Promise<void> | undefined;
  if (scenario === "streaming-end") {
    streamHold = new Promise<void>((resolve) => {
      releaseStream = resolve;
    });
  }
  return {
    environment: createFakeSessionEnvironment(environmentOptions(scenario, setup, streamHold)),
    config: fakeSessionConfig(config),
    anotherSessionActive: scenario === "in-progress",
    modelLoading: scenario === "loading",
    notifyOff: scenario === "notify-off",
    releaseStream,
  };
}

/** What the browser tests can drive from the page (development only). */
export interface FakeSessionBridge {
  emitFrame(verdict: FrameVerdict, changed?: boolean, note?: string): void;
  emitModelLost(reason?: string): void;
  emitShareStopped(): void;
  emitSlotChanged(anotherSessionActive: boolean): void;
  closePip(): void;
  pipOpen(): boolean;
  notifications(): string[];
  spoken(): string[];
  voiceQueued(): string[];
  voiceStarted(): string[];
  playNextVoice(): void;
  /** Releases the chunk the streaming-end scenario is holding. */
  releaseStream(): void;
  caption(): string;
  finishes(): number;
  phase(): unknown;
  context(): { place: unknown; mode: unknown; setupProblem: unknown };
}

declare global {
  interface Window {
    __sessionFake?: FakeSessionBridge;
  }
}

export function createFakeSessionBridge(
  environment: FakeSessionEnvironment,
  phase: () => unknown,
  context: () => { place: unknown; mode: unknown; setupProblem: unknown },
  releaseStream?: () => void,
): FakeSessionBridge {
  return {
    emitFrame(verdict, changed, note) {
      environment.emitFrame(verdict, changed, note);
    },
    emitModelLost(reason) {
      environment.emitModelLost(reason);
    },
    emitShareStopped() {
      environment.emitShareStopped();
    },
    emitSlotChanged(anotherSessionActive) {
      environment.emitSlotChanged(anotherSessionActive);
    },
    closePip() {
      environment.pip.emitClose();
    },
    pipOpen() {
      return environment.pip.isOpen();
    },
    notifications() {
      return environment.sentNotifications.map((notification) => notification.kind);
    },
    spoken() {
      return [...environment.spoken];
    },
    voiceQueued() {
      return [...environment.voice.pending];
    },
    voiceStarted() {
      return [...environment.voice.started];
    },
    playNextVoice() {
      environment.voice.playNext();
    },
    releaseStream() {
      releaseStream?.();
    },
    caption() {
      return environment.captions.getSnapshot().text;
    },
    finishes() {
      return environment.persistenceRecords.finishes.length;
    },
    phase,
    context,
  };
}

export type { SessionEnvironment };
