import type {
  BuddyReplyInput,
  FrameVerdict,
  JudgeInput,
  JudgeResult,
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
import type { NotificationPermissionState, SessionNotifications } from "./notifications";
import type { SessionPersistence } from "./persistence";
import type { PipManager } from "./pip";
import type { CapturedFrame, ScreenCapture, ShareStartResult } from "./screen";
import type { SpeechSession, SpeechSessionHandlers } from "./speech";
import type { TrustedClock } from "./trusted-time";
import type { SessionVoice } from "./voice";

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

export type FakePersistence = SessionPersistence & {
  readonly starts: SessionStartRecord[];
  readonly finishes: SessionRecord[];
  readonly heartbeats: number;
  readonly staleSettlements: number;
  /** Delivers a slot update as the real watcher would. */
  emitSlotChanged(anotherSessionActive: boolean): void;
};

export function createFakePersistence(): FakePersistence {
  const starts: SessionStartRecord[] = [];
  const finishes: SessionRecord[] = [];
  const slotListeners = new Set<(anotherSessionActive: boolean) => void>();
  let heartbeats = 0;
  let staleSettlements = 0;
  let currentId: string | null = null;
  return {
    starts,
    finishes,
    get heartbeats() {
      return heartbeats;
    },
    get staleSettlements() {
      return staleSettlements;
    },
    async start(record) {
      starts.push(record);
      currentId = record.id;
    },
    async heartbeat() {
      heartbeats += 1;
    },
    async finish(record) {
      finishes.push(record);
      currentId = null;
    },
    async settleStale() {
      staleSettlements += 1;
      return [];
    },
    activeId: () => currentId,
    watchSlot(listener) {
      slotListeners.add(listener);
      return () => {
        slotListeners.delete(listener);
      };
    },
    emitSlotChanged(anotherSessionActive) {
      for (const listener of slotListeners) listener(anotherSessionActive);
    },
  };
}

export interface FakeNotifications extends SessionNotifications {
  readonly sent: SessionNotification[];
  /** Turns a default permission into granted, like a click would. */
  grant(): void;
}

export function createFakeNotifications(
  initial: NotificationPermissionState = "granted",
): FakeNotifications {
  const sent: SessionNotification[] = [];
  let permission = initial;
  return {
    sent,
    send(notification) {
      if (permission === "granted") sent.push(notification);
    },
    permission: () => permission,
    async requestPermission() {
      if (permission === "default") permission = "granted";
      return permission;
    },
    grant() {
      permission = "granted";
    },
    closeAll() {},
  };
}

export interface FakePipManager extends PipManager {
  readonly opens: number;
  readonly closeEvents: number;
  emitClose(): void;
}

export function createFakePipManager(): FakePipManager {
  const listeners = new Set<() => void>();
  let open = false;
  let opens = 0;
  let closeEvents = 0;
  const notifyClosed = () => {
    closeEvents += 1;
    for (const listener of listeners) listener();
  };
  return {
    async open() {
      opens += 1;
      open = true;
      return true;
    },
    update() {},
    close() {
      if (!open) return;
      open = false;
      notifyClosed();
    },
    isOpen: () => open,
    onClose(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      open = false;
      listeners.clear();
    },
    emitClose() {
      if (!open) return;
      open = false;
      notifyClosed();
    },
    get opens() {
      return opens;
    },
    get closeEvents() {
      return closeEvents;
    },
  };
}

export interface FakeSessionVoice extends SessionVoice {
  readonly prepared: string[][];
  readonly spoken: string[];
  readonly unloads: number;
}

export function createFakeSessionVoice(): FakeSessionVoice {
  const prepared: string[][] = [];
  const spoken: string[] = [];
  let unloads = 0;
  let loaded = false;
  return {
    prepared,
    spoken,
    get unloads() {
      return unloads;
    },
    async prepareNudgeLines(lines) {
      prepared.push([...lines]);
      loaded = true;
    },
    speak(text) {
      spoken.push(text);
      loaded = true;
    },
    unload() {
      unloads += 1;
      loaded = false;
    },
    isLoaded: () => loaded,
  };
}

export interface FakeSpeechSession extends SpeechSession {
  readonly starts: number;
  readonly cancels: number;
  emitResult(text: string): void;
  emitLevel(level: number): void;
}

export function createFakeSpeechSession(): FakeSpeechSession {
  let handlers: SpeechSessionHandlers | null = null;
  let listening = false;
  let starts = 0;
  let cancels = 0;
  const emitListening = (next: boolean) => {
    listening = next;
    handlers?.onListening(next);
  };
  return {
    get starts() {
      return starts;
    },
    get cancels() {
      return cancels;
    },
    start(next) {
      starts += 1;
      handlers = next;
      emitListening(true);
    },
    stop() {
      emitListening(false);
    },
    cancel() {
      cancels += 1;
      emitListening(false);
      handlers = null;
    },
    dispose() {
      this.cancel();
    },
    isListening: () => listening,
    emitResult(text) {
      emitListening(false);
      handlers?.onResult(text);
    },
    emitLevel(level) {
      handlers?.onLevel(level);
    },
  };
}

export interface FakeTrustedClock extends TrustedClock {
  readonly syncs: number;
  setOffset(milliseconds: number): void;
}

export function createFakeTrustedClock(base = Date.now()): FakeTrustedClock {
  let offset = 0;
  let synced = true;
  let syncs = 0;
  return {
    get syncs() {
      return syncs;
    },
    async sync() {
      syncs += 1;
      synced = true;
      return offset;
    },
    now: () => base + offset,
    offset: () => offset,
    isSynced: () => synced,
    lastSyncedAt: () => base,
    setOffset(milliseconds) {
      offset = milliseconds;
    },
  };
}

export interface FakeSessionOptions {
  judge?: JudgeResult;
  nano?: FakeNanoOptions;
  share?: ShareStartResult;
  now?: () => number;
  newSessionId?: () => string;
  notifications?: NotificationPermissionState;
}

export interface FakeSessionEnvironment extends SessionEnvironment {
  readonly nano: FakeNano;
  readonly judgeInputs: JudgeInput[];
  readonly persistenceRecords: FakePersistence;
  readonly notifications: FakeNotifications;
  readonly voice: FakeSessionVoice;
  readonly pip: FakePipManager;
  readonly speech: FakeSpeechSession;
  readonly clock: FakeTrustedClock;
  readonly sentNotifications: SessionNotification[];
  readonly spoken: string[];
  readonly nudgeLines: string[][];
  readonly buddyInputs: BuddyReplyInput[];
  /** Connects the adapter events to the actor (key names, share, PiP). */
  connect(sink: (event: SessionEvent) => void): void;
  emitFrame(verdict: FrameVerdict, changed?: boolean, note?: string): void;
  emitModelLost(reason?: string): void;
  emitShareStopped(): void;
  emitSlotChanged(anotherSessionActive: boolean): void;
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
  const notifications = createFakeNotifications(options.notifications);
  const voice = createFakeSessionVoice();
  const pip = createFakePipManager();
  const speech = createFakeSpeechSession();
  const clock = createFakeTrustedClock();
  const buddyInputs: BuddyReplyInput[] = [];
  let sink: ((event: SessionEvent) => void) | null = null;
  let screenSend: ((event: SessionScreenEvent) => void) | null = null;
  let screenPaused = false;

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
    notifications,
    voice,
    pip,
    speech,
    clock,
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
    notifications,
    voice,
    pip,
    speech,
    clock,
    sentNotifications: notifications.sent,
    spoken: voice.spoken,
    nudgeLines: voice.prepared,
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
    emitSlotChanged(anotherSessionActive) {
      persistence.emitSlotChanged(anotherSessionActive);
    },
    get pipOpens() {
      return pip.opens;
    },
  };
}
