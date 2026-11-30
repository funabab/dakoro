import type {
  BuddyReplyInput,
  FrameVerdict,
  JudgeInput,
  JudgeResult,
  SessionConfig,
  SessionEvent,
  SessionNotification,
  SessionRecord,
  SessionScreenEvent,
  SessionStartRecord,
} from "~/features/session/machine/types";
import type { NanoAvailability } from "~/lib/device/prompt-api";
import type { SpeechQuality } from "~/lib/device/speech";
import { createSessionDeps, type SessionEnvironment } from "~/lib/session/create-session-deps";
import type { JudgeAdapter } from "~/lib/session/judge";
import {
  type NanoClient,
  type NanoGenerateRequest,
  type NanoSchemaName,
  NanoUnavailableError,
} from "~/lib/session/nano";
import type {
  NotificationPermissionState,
  SessionNotifications,
} from "~/lib/session/notifications";
import type { SessionPersistence } from "~/lib/session/persistence";
import type { PipManager } from "~/lib/session/pip";
import type { CapturedFrame, ScreenCapture, ShareStartResult } from "~/lib/session/screen";
import type {
  SpeechSession,
  SpeechSessionError,
  SpeechSessionHandlers,
} from "~/lib/session/speech";
import type { TrustedClock } from "~/lib/session/trusted-time";
import type { SessionVoice } from "~/lib/session/voice";

/**
 * Deterministic stand-ins for every session adapter, exported from the app
 * (not a test file) so the session screens, the design-system showcase and
 * Playwright can run the whole machine without Nano, the cloud, a screen or
 * Firestore (TECH-STACK 11).
 */

export interface FakeNanoStreamOptions {
  /** The chunks `stream()` yields; defaults to the whole buddy answer once. */
  readonly chunks?: readonly string[];
  /** Milliseconds before the first chunk. */
  readonly firstChunkMs?: number;
  /** Milliseconds between chunks. */
  readonly chunkMs?: number;
  /** How many chunks are out before `hold` is awaited; defaults to all. */
  readonly holdAfter?: number;
  /** The stream pauses or stays open until this settles, for tests. */
  readonly hold?: Promise<void>;
}

export interface FakeNanoOptions {
  /** One answer, or a list consumed per call; the last one repeats. */
  readonly frame?: string | readonly string[];
  readonly keyNames?: string | readonly string[];
  readonly buddy?: string | readonly string[];
  /** Nano's answer when it stands in for the cloud judge (PRD 9.7). */
  readonly judge?: string | readonly string[];
  /** Chunk timing for streamed replies (PRD 9.9). */
  readonly stream?: FakeNanoStreamOptions;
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
  judge: '{"verdict":"unclear","summary":"Nano could not tell."}',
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
    judge: [...(typeof options.judge === "string" ? [options.judge] : (options.judge ?? []))],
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

  function wait(ms: number): Promise<void> {
    return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
  }

  const client: NanoClient = {
    availability: async () => availability,
    async generate(request) {
      if (availability !== "available") throw new NanoUnavailableError(availability);
      calls.push(request);
      return take(queues[request.schema]);
    },
    async *stream(request) {
      if (availability !== "available") throw new NanoUnavailableError(availability);
      calls.push(request);
      const answer = take(queues[request.schema]);
      const chunks = options.stream?.chunks ?? [answer];
      if (chunks.length === 0) return;
      const holdAfter = options.stream?.holdAfter ?? chunks.length;
      await wait(options.stream?.firstChunkMs ?? 0);
      for (let index = 0; index < chunks.length; index += 1) {
        if (request.signal?.aborted) return;
        if (index > 0) await wait(options.stream?.chunkMs ?? 0);
        if (request.signal?.aborted) return;
        yield chunks[index] ?? "";
        if (options.stream?.hold && index + 1 === holdAfter) await options.stream.hold;
      }
      if (options.stream?.hold && holdAfter > chunks.length) await options.stream.hold;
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
  result: JudgeResult | readonly JudgeResult[] = { verdict: "done", summary: "Looks finished." },
): FakeJudge {
  const inputs: JudgeInput[] = [];
  const queue = Array.isArray(result) ? [...result] : [result];
  const fallback = queue[queue.length - 1] ?? { verdict: "done", summary: "Looks finished." };
  return {
    inputs,
    async judge(input) {
      inputs.push(input);
      return takeValue(queue, fallback);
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
    // The fake start resolves at once, so no late claim can land. A fake has
    // nothing to release.
    abandon() {},
    watchSlot(listener) {
      slotListeners.add(listener);
      return () => {
        slotListeners.delete(listener);
      };
    },
    dispose() {
      slotListeners.clear();
    },
    emitSlotChanged(anotherSessionActive) {
      for (const listener of slotListeners) listener(anotherSessionActive);
    },
  };
}

export interface FakeNotifications extends SessionNotifications {
  readonly sent: SessionNotification[];
  readonly closed: SessionNotification["kind"][];
  /** Turns a default permission into granted, like a click would. */
  grant(): void;
}

export function createFakeNotifications(
  initial: NotificationPermissionState = "granted",
): FakeNotifications {
  const sent: SessionNotification[] = [];
  const closed: SessionNotification["kind"][] = [];
  let permission = initial;
  return {
    sent,
    closed,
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
    close(kind) {
      closed.push(kind);
    },
    closeAll() {
      for (const notification of sent) closed.push(notification.kind);
    },
  };
}

export interface FakePipManagerOptions {
  /** One result, or a list consumed per open; the last one repeats. */
  readonly open?: boolean | readonly boolean[];
}

export interface FakePipManager extends PipManager {
  readonly opens: number;
  readonly closeEvents: number;
  emitClose(): void;
}

export function createFakePipManager(options: FakePipManagerOptions = {}): FakePipManager {
  const listeners = new Set<() => void>();
  const results = [...(typeof options.open === "boolean" ? [options.open] : (options.open ?? []))];
  if (results.length === 0) results.push(false);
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
      if (open) return true;
      // The real manager usually resolves false after the share picker
      // because Chrome's activation has expired by then.
      if (!takeValue(results, false)) return false;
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
  /** Every line requested, including each streamed chunk. */
  readonly spoken: string[];
  /** Lines requested but not started yet; End or a stop clears these. */
  readonly pending: string[];
  /** Lines whose audio started, in order. */
  readonly started: string[];
  /** When each started line began, matching `started` by index. */
  readonly startedAt: number[];
  readonly unloads: number;
  readonly stops: number;
  /** Starts the next queued line in manual mode. */
  playNext(): void;
}

export interface FakeSessionVoiceOptions {
  /**
   * Lines wait for `playNext()` instead of starting on `speak()`, so a test
   * can hold audio behind the text and prove captions never run ahead.
   */
  readonly manual?: boolean;
}

export function createFakeSessionVoice(options: FakeSessionVoiceOptions = {}): FakeSessionVoice {
  const prepared: string[][] = [];
  const spoken: string[] = [];
  const started: string[] = [];
  const startedAt: number[] = [];
  const queue: string[] = [];
  const startListeners = new Set<(text: string) => void>();
  const endListeners = new Set<(text: string) => void>();
  let streamedWhole: string | null = null;
  let unloads = 0;
  let stops = 0;
  let loaded = false;

  function settle(text: string): void {
    for (const listener of endListeners) listener(text);
  }

  function startNext(): void {
    const line = queue.shift();
    if (line === undefined) return;
    started.push(line);
    startedAt.push(performance.now());
    for (const listener of startListeners) listener(line);
    settle(line);
  }

  return {
    prepared,
    spoken,
    get pending() {
      return [...queue];
    },
    started,
    startedAt,
    get unloads() {
      return unloads;
    },
    get stops() {
      return stops;
    },
    async prepareNudgeLines(lines) {
      prepared.push([...lines]);
      loaded = true;
    },
    speak(text, speakOptions) {
      const line = text.replace(/\s+/g, " ").trim();
      if (line.length === 0) return;
      if (streamedWhole !== null && line === streamedWhole) {
        streamedWhole = null;
        return;
      }
      if (speakOptions?.dedupe !== false && queue.includes(line)) {
        // Like the real voice: the duplicate is not spoken, but its line
        // settles so a caption waiting on it cannot stick.
        settle(line);
        return;
      }
      spoken.push(line);
      loaded = true;
      queue.push(line);
      if (!options.manual) startNext();
    },
    markSpoken(text) {
      const line = text.replace(/\s+/g, " ").trim();
      streamedWhole = line.length > 0 ? line : null;
    },
    onLineStart(listener) {
      startListeners.add(listener);
      return () => startListeners.delete(listener);
    },
    onLineEnd(listener) {
      endListeners.add(listener);
      return () => endListeners.delete(listener);
    },
    stop() {
      stops += 1;
      queue.length = 0;
      streamedWhole = null;
    },
    playNext() {
      startNext();
    },
    unload() {
      unloads += 1;
      stops += 1;
      queue.length = 0;
      loaded = false;
    },
    isLoaded: () => loaded,
  };
}

export interface FakeSpeechSession extends SpeechSession {
  readonly starts: number;
  readonly cancels: number;
  readonly errors: SpeechSessionError[];
  readonly results: string[];
  /** Queues the words Chrome would report final when the turn ends. */
  say(text: string): void;
  emitResult(text: string): void;
  emitLevel(level: number): void;
  /** Reports a listening change with no result, as Chrome does at its limit. */
  emitListening(listening: boolean): void;
}

export interface FakeSpeechSessionOptions {
  /** The quality onboarding settled on; absent means voice input is off. */
  readonly quality?: SpeechQuality | (() => SpeechQuality | undefined);
}

export function createFakeSpeechSession(options: FakeSpeechSessionOptions = {}): FakeSpeechSession {
  let handlers: SpeechSessionHandlers | null = null;
  let listening = false;
  let starts = 0;
  let cancels = 0;
  let pending = "";
  const errors: SpeechSessionError[] = [];
  const results: string[] = [];
  const quality = () =>
    typeof options.quality === "function" ? options.quality() : options.quality;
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
    errors,
    results,
    start(next) {
      if (!quality()) {
        // The real session reports unavailable without a settled quality.
        next.onListening(false);
        errors.push("unavailable");
        next.onError("unavailable");
        return;
      }
      starts += 1;
      handlers = next;
      pending = "";
      emitListening(true);
    },
    stop() {
      const send = handlers;
      const text = pending;
      pending = "";
      emitListening(false);
      handlers = null;
      if (send && text.length > 0) {
        results.push(text);
        send.onResult(text);
      }
    },
    cancel() {
      cancels += 1;
      pending = "";
      emitListening(false);
      handlers = null;
    },
    dispose() {
      this.cancel();
    },
    isListening: () => listening,
    say(text) {
      pending = text;
    },
    emitResult(text) {
      emitListening(false);
      results.push(text);
      handlers?.onResult(text);
    },
    emitLevel(level) {
      handlers?.onLevel(level);
    },
    emitListening(next) {
      emitListening(next);
    },
  };
}

export interface FakeTrustedClock extends TrustedClock {
  readonly syncs: number;
  setOffset(milliseconds: number): void;
}

export interface FakeTrustedClockOptions {
  /** Defaults to `Date.now`, so the fake clock advances like the real one. */
  readonly now?: () => number;
}

export function createFakeTrustedClock(options: FakeTrustedClockOptions = {}): FakeTrustedClock {
  const nowLocal = options.now ?? (() => Date.now());
  let offset = 0;
  let lastSync: number | null = null;
  let syncs = 0;
  return {
    get syncs() {
      return syncs;
    },
    async sync() {
      syncs += 1;
      lastSync = nowLocal();
      return offset;
    },
    now: () => nowLocal() + offset,
    offset: () => offset,
    isSynced: () => lastSync !== null,
    lastSyncedAt: () => lastSync,
    setOffset(milliseconds) {
      offset = milliseconds;
    },
  };
}

export interface FakeSessionOptions {
  /** One result, or a list consumed per judge call; the last one repeats. */
  judge?: JudgeResult | readonly JudgeResult[];
  nano?: FakeNanoOptions;
  share?: ShareStartResult;
  now?: () => number;
  newSessionId?: () => string;
  notifications?: NotificationPermissionState;
  /** One PiP open result, or a list; the last repeats. Default false. */
  pip?: boolean | readonly boolean[];
  /** The quality onboarding settled on; absent means voice input is off. */
  speechQuality?: SpeechQuality | (() => SpeechQuality | undefined);
  /** Hold each spoken line until the test calls `playNext()`. */
  voice?: FakeSessionVoiceOptions;
  /** Whether Buddy speaks aloud; defaults to true. */
  speaksAloud?: boolean;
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
  const voice = createFakeSessionVoice(options.voice);
  const pip = createFakePipManager({ open: options.pip });
  const speech = createFakeSpeechSession({ quality: options.speechQuality });
  const clock = createFakeTrustedClock({ now: options.now });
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
    speaksAloud: () => options.speaksAloud ?? true,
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
  environment.buddy.reply = (input, signal) => {
    buddyInputs.push(input);
    return fakeBuddy(input, signal);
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

/**
 * The timings the screen tests use. The off-task nudge threshold is one
 * second instead of two minutes, so a test can watch a real nudge appear;
 * the idle threshold stays long because a one-second idle would keep
 * interrupting the off-task sequence. Everything else is short but never
 * zero: the machine and the fake adapters share the wall clock, and the
 * threshold is compressed instead of frozen.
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
