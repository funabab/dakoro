import type {
  BuddyReplyInput,
  FrameVerdict,
  JudgeInput,
  JudgeResult,
  SessionDeps,
  SessionEvent,
  SessionNotification,
  SessionRecord,
  SessionScreenEvent,
  SessionStartRecord,
} from "~/app/session/machine/types";
import type { NanoAvailability } from "~/lib/device/prompt-api";
import { createSessionDeps, type SessionEnvironment } from "./create-session-deps";
import type { JudgeAdapter } from "./judge";
import {
  type NanoClient,
  type NanoGenerateRequest,
  type NanoSchemaName,
  NanoUnavailableError,
} from "./nano";
import type { CapturedFrame, ScreenCapture, ShareStartResult } from "./screen";

/**
 * Deterministic stand-ins for every session adapter, exported from the app
 * (not a test file) so the session screens, the design-system showcase and
 * Playwright can run the whole machine without Nano, the cloud, a screen or
 * Firestore (TECH-STACK 11).
 */

export interface FakeNanoOptions {
  /** One answer, or a list consumed per call; the last one repeats. */
  readonly frame?: string | readonly string[];
  readonly keyNames?: string | readonly string[];
  readonly buddy?: string | readonly string[];
  /** The model state `availability()` and every call see. */
  readonly availability?: NanoAvailability;
  /** One reload result, or a list consumed per call; the last one repeats. */
  readonly reload?: boolean | readonly boolean[];
}

export interface FakeNano extends NanoClient {
  readonly calls: NanoGenerateRequest[];
  readonly loads: number;
  readonly reloads: number;
}

const DEFAULT_NANO: Record<NanoSchemaName, string> = {
  frame: '{"verdict":"on-task"}',
  "key-names": '{"keyNames":["focus"]}',
  buddy: "Let's get started.",
};

function take(queue: string[]): string {
  if (queue.length > 1) return queue.shift() ?? "";
  return queue[0] ?? "";
}

function takeValue<T>(queue: T[], fallback: T): T {
  if (queue.length > 1) return queue.shift() ?? fallback;
  return queue[0] ?? fallback;
}

export function createFakeNano(options: FakeNanoOptions = {}): FakeNano {
  const queues: Record<NanoSchemaName, string[]> = {
    frame: [...(typeof options.frame === "string" ? [options.frame] : (options.frame ?? []))],
    "key-names": [
      ...(typeof options.keyNames === "string" ? [options.keyNames] : (options.keyNames ?? [])),
    ],
    buddy: [...(typeof options.buddy === "string" ? [options.buddy] : (options.buddy ?? []))],
  };
  for (const schema of Object.keys(queues) as NanoSchemaName[]) {
    if (queues[schema].length === 0) queues[schema].push(DEFAULT_NANO[schema]);
  }

  const availability = options.availability ?? "available";
  const reloads: boolean[] = [
    ...(typeof options.reload === "boolean" ? [options.reload] : (options.reload ?? [])),
  ];
  if (reloads.length === 0) reloads.push(true);

  const calls: NanoGenerateRequest[] = [];
  let loads = 0;
  let reloadCount = 0;

  const client: NanoClient = {
    availability: async () => availability,
    async generate(request) {
      if (availability !== "available") throw new NanoUnavailableError(availability);
      calls.push(request);
      return take(queues[request.schema]);
    },
    async ensureLoaded() {
      if (availability !== "available") throw new NanoUnavailableError(availability);
      loads += 1;
    },
    async reload() {
      reloadCount += 1;
      if (availability !== "available") return false;
      return takeValue(reloads, true);
    },
  };

  return {
    ...client,
    calls,
    get loads() {
      return loads;
    },
    get reloads() {
      return reloadCount;
    },
  };
}

export interface FakeJudge extends JudgeAdapter {
  readonly inputs: JudgeInput[];
}

export function createFakeJudge(
  result: JudgeResult = { verdict: "done", summary: "Looks finished." },
): FakeJudge {
  const inputs: JudgeInput[] = [];
  return {
    inputs,
    async judge(input) {
      inputs.push(input);
      return result;
    },
  };
}

export interface FakeScreenCapture extends ScreenCapture {
  emitFrame(frame: CapturedFrame): void;
  emitShareStopped(): void;
}

export interface FakeScreenCaptureOptions {
  /** What the picker returns; the start, wrong-surface and cancel paths. */
  readonly share?: ShareStartResult;
}

export function createFakeScreenCapture(options: FakeScreenCaptureOptions = {}): FakeScreenCapture {
  const share: ShareStartResult = options.share ?? { kind: "started", surface: "monitor" };
  let callback: ((frame: CapturedFrame) => void) | null = null;
  let paused = false;
  let sharing = false;
  const stopped = new Set<() => void>();

  return {
    requestShare: async (): Promise<ShareStartResult> => {
      sharing = share.kind === "started";
      paused = false;
      return share;
    },
    start(next) {
      callback = next;
      paused = false;
    },
    unwatch() {
      callback = null;
      paused = false;
    },
    async settle() {
      // The fake has no asynchronous grab; the last frame is already out.
    },
    pause() {
      // The real capture keeps its callback and only stops scheduling.
      paused = true;
    },
    resume() {
      paused = false;
    },
    stopShare() {
      sharing = false;
      callback = null;
      paused = false;
    },
    dispose() {
      sharing = false;
      callback = null;
      paused = false;
      stopped.clear();
    },
    onShareStopped(listener) {
      stopped.add(listener);
      return () => stopped.delete(listener);
    },
    get sharing() {
      return sharing;
    },
    emitFrame(frame) {
      if (!paused) callback?.(frame);
    },
    emitShareStopped() {
      if (!sharing) return;
      sharing = false;
      callback = null;
      paused = false;
      for (const listener of stopped) listener();
    },
  };
}

export type FakePersistence = SessionDeps["persistence"] & {
  readonly starts: SessionStartRecord[];
  readonly finishes: SessionRecord[];
  readonly heartbeats: number;
};

export function createFakePersistence(): FakePersistence {
  const starts: SessionStartRecord[] = [];
  const finishes: SessionRecord[] = [];
  let heartbeats = 0;
  return {
    starts,
    finishes,
    get heartbeats() {
      return heartbeats;
    },
    async start(record) {
      starts.push(record);
    },
    async heartbeat() {
      heartbeats += 1;
    },
    async finish(record) {
      finishes.push(record);
    },
  };
}

export interface FakeSessionOptions {
  judge?: JudgeResult;
  nano?: FakeNanoOptions;
  share?: ShareStartResult;
  now?: () => number;
  newSessionId?: () => string;
}

export interface FakeSessionEnvironment extends SessionEnvironment {
  readonly nano: FakeNano;
  readonly judgeInputs: JudgeInput[];
  readonly persistenceRecords: FakePersistence;
  readonly sentNotifications: SessionNotification[];
  readonly spoken: string[];
  readonly nudgeLines: string[][];
  readonly buddyInputs: BuddyReplyInput[];
  /** Connects the KEY_NAMES_PREPARED and SHARE_STOPPED events to the actor. */
  connect(sink: (event: SessionEvent) => void): void;
  emitFrame(verdict: FrameVerdict, changed?: boolean, note?: string): void;
  emitModelLost(reason?: string): void;
  emitShareStopped(): void;
  readonly pipOpens: number;
}

/**
 * A complete session environment with no browser, model or network. The
 * screen adapter is bypassed: `emitFrame`/`emitModelLost` send exactly the
 * events the real watcher would, so a screen can drive the machine directly.
 */
export function createFakeSessionEnvironment(
  options: FakeSessionOptions = {},
): FakeSessionEnvironment {
  const nano = createFakeNano(options.nano);
  const judge = createFakeJudge(options.judge);
  const persistence = createFakePersistence();
  const notifications: SessionNotification[] = [];
  const spoken: string[] = [];
  const nudgeLines: string[][] = [];
  const buddyInputs: BuddyReplyInput[] = [];
  let sink: ((event: SessionEvent) => void) | null = null;
  let screenSend: ((event: SessionScreenEvent) => void) | null = null;
  let screenPaused = false;
  let pipOpens = 0;

  const environment = createSessionDeps({
    config: {
      changeCheckIntervalMs: 1000,
      stillFrameIntervalSeconds: 30,
      changeThresholdPercent: 2,
    },
    nano,
    judge,
    persistence,
    screen: createFakeScreenCapture({ share: options.share }),
    notifications: {
      send: (notification) => {
        notifications.push(notification);
      },
    },
    voice: {
      prepareNudgeLines: async (lines) => {
        nudgeLines.push([...lines]);
      },
      speak: (text) => {
        spoken.push(text);
      },
    },
    pip: {
      open: async () => {
        pipOpens += 1;
        return true;
      },
    },
    now: options.now,
    newSessionId: options.newSessionId,
    onEvent: (event) => sink?.(event),
  });

  // The fake screen is driven directly, not through capture and Nano, so UI
  // demos can say exactly which frame verdict arrives and when. `pause` stops
  // delivery like the real watcher does after MODEL_LOST, and `resume` lets
  // frames through again.
  environment.screen.watch = (send) => {
    screenSend = send;
    screenPaused = false;
  };
  environment.screen.unwatch = () => {
    screenSend = null;
    screenPaused = false;
  };
  environment.screen.settle = async () => undefined;
  environment.screen.pause = () => {
    screenPaused = true;
  };
  environment.screen.resume = () => {
    screenPaused = false;
  };
  environment.screen.stopShare = () => undefined;

  const fakeBuddy = environment.buddy.reply;
  environment.buddy.reply = (input) => {
    buddyInputs.push(input);
    return fakeBuddy(input);
  };

  return {
    ...environment,
    nano,
    judgeInputs: judge.inputs,
    persistenceRecords: persistence,
    sentNotifications: notifications,
    spoken,
    nudgeLines,
    buddyInputs,
    connect(next) {
      sink = next;
    },
    emitFrame(verdict, changed = true, note) {
      if (screenPaused) return;
      screenSend?.(
        note === undefined
          ? { type: "FRAME_READ", verdict, changed }
          : { type: "FRAME_READ", verdict, changed, note },
      );
    },
    emitModelLost(reason = "Gemini Nano is not available on this device.") {
      // The real watcher pauses capture before it reports model loss.
      screenPaused = true;
      screenSend?.({ type: "MODEL_LOST", reason });
    },
    emitShareStopped() {
      sink?.({ type: "SHARE_STOPPED" });
    },
    get pipOpens() {
      return pipOpens;
    },
  };
}
