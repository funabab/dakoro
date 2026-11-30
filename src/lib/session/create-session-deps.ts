import type { SessionConfig, SessionDeps, SessionEvent } from "~/features/session/machine/types";
import type { CloudAi } from "~/lib/cloud-ai";
import type { SpeechQuality } from "~/lib/device/speech";
import type { ReaderRoute } from "~/lib/models/route";
import type { OcrEngine } from "~/lib/ocr/engine";
import { createBuddyReplies } from "./buddy";
import { createCaptionStore, type ReplyCaptions } from "./captions";
import { type CloudFrameReaderOptions, createCloudFrameReader } from "./cloud-frame-reader";
import { type CloudLimitStore, createCloudLimitStore } from "./cloud-limit";
import { createCloudKeyNames } from "./cloud-text";
import { createFixedBuddyReplies } from "./fixed-buddy";
import { createFrameReader } from "./frame-reader";
import { createJudge, createNanoJudgeModel, type JudgeAdapter } from "./judge";
import { createKeyNamesAdapter } from "./key-names";
import { createNanoClient, type NanoClient } from "./nano";
import { createSessionNotifications, type SessionNotifications } from "./notifications";
import {
  createSessionPersistence,
  type SessionPersistence,
  type SessionRecordStore,
  SessionSlotLostError,
} from "./persistence";
import { createPipManager, type PipManager } from "./pip";
import { createScreenCapture, type ScreenCapture, type ShareStartResult } from "./screen";
import { createScreenWatcher } from "./screen-watcher";
import { createSpeechSession, type SessionSpeechOptions, type SpeechSession } from "./speech";
import { createTrustedClock, type TrustedClock } from "./trusted-time";
import { createSessionVoice, type SessionVoice } from "./voice";

type WatchConfig = Pick<
  SessionConfig,
  "changeCheckIntervalMs" | "stillFrameIntervalSeconds" | "changeThresholdPercent"
>;

/**
 * The real browser and cloud adapters, wired to the machine's SessionDeps
 * (TECH-STACK 5.1). The object is a SessionDeps itself, so it can be passed
 * straight to `createSessionMachine`; the extra members are what the session
 * screen needs around it.
 *
 * `persistence` and the adapter set are required by the real app but every
 * one can be replaced by a unit test.
 */
export interface SessionEnvironment extends SessionDeps {
  persistence: SessionPersistence;
  voice: SessionVoice;
  notifications: SessionNotifications;
  pip: PipManager;
  /** The voice-input turn; not part of SessionDeps because only Buddy talks. */
  speech: SpeechSession;
  /** Buddy's reply captions, revealed with the voice (PRD 9.9). */
  captions: ReplyCaptions;
  /** Says when the cloud model's limit stopped the watching or the judge (PRD 9.6, 9.7). */
  cloudLimit: CloudLimitStore;
  /** Hosting's time, for display and for deciding when a heartbeat is stale. */
  clock: TrustedClock;
  share: {
    /** Call straight from the Share click: the picker needs activation. */
    request(): Promise<ShareStartResult>;
    /** Fires when Chrome's Stop sharing ends the share. */
    onStopped(listener: () => void): () => void;
  };
  setup: {
    /** Keeps the session view's goal current; clears key names like SET_GOAL. */
    setGoal(goal: string): void;
    setKeyNames(keyNames: readonly string[]): void;
    get(): { readonly goal: string; readonly keyNames: readonly string[] };
  };
  dispose(): void;
}

/** A store plus the timeout `createSessionPersistence` needs, without a clock. */
export interface SessionPersistenceStore {
  readonly store: SessionRecordStore;
  /** Must match `VITE_HEARTBEAT_TIMEOUT_SECONDS` and `firestore.rules`. */
  readonly heartbeatTimeoutMs: number;
}

export interface CreateSessionDepsOptions {
  config: WatchConfig;
  /**
   * A ready persistence, or a store to wrap with this deps' trusted clock.
   * The store form keeps `now` on Hosting's time instead of the device's.
   */
  persistence: SessionPersistence | SessionPersistenceStore;
  clock?: TrustedClock;
  /**
   * Which reader this device uses (PRD 8.2). `"device"`, the default, is
   * Gemini Nano for everything on the device, exactly as before. `"cloud"` is
   * a device without Nano: `ocr` and `cloud` are then required, Nano is never
   * asked, and Buddy's lines are fixed copy.
   */
  reader?: ReaderRoute;
  /** The on-device text reader, on the cloud route. */
  ocr?: OcrEngine;
  /** The cloud provider, on the cloud route. */
  cloud?: () => Promise<Pick<CloudAi, "generate">>;
  /** The key names model on the cloud route; defaults to one over `cloud`. */
  cloudKeyNames?: Pick<NanoClient, "generate">;
  /** How carefully the cloud reader spends calls (TECH-STACK 7.4). */
  cloudReads?: Pick<
    CloudFrameReaderOptions,
    "minIntervalMs" | "sameScreenMs" | "backoffMs" | "maxCallsPerSession"
  >;
  nano?: NanoClient;
  judge?: JudgeAdapter;
  screen?: ScreenCapture;
  voice?: SessionVoice;
  notifications?: SessionNotifications;
  pip?: PipManager;
  speech?: SpeechSession;
  /** The quality the onboarding check settled on, or a getter for it. */
  speechQuality?: SpeechQuality | (() => SpeechQuality | undefined);
  /** The spoken reply cap (PRD Appendix A, default 30). */
  spokenReplyLimitSeconds?: SessionSpeechOptions["limitSeconds"];
  /** The "Buddy speaks aloud" setting, read for each reply (PRD 9.9). */
  speaksAloud?: () => boolean;
  now?: () => number;
  newSessionId?: () => string;
  /**
   * The UI's way into the actor: KEY_NAMES_PREPARED, SHARE_STOPPED and the
   * PiP window closing (ATTENTION_CHANGED with pipOpen false).
   */
  onEvent?: (event: SessionEvent) => void;
}

const DEFAULT_SPOKEN_REPLY_LIMIT_SECONDS = 30;

function isSlotLost(error: unknown): boolean {
  return (
    error instanceof SessionSlotLostError ||
    (typeof error === "object" &&
      error !== null &&
      (error as { code?: unknown }).code === "slot-lost")
  );
}

/**
 * The machine's heartbeat action swallows errors, so a takeover would leave
 * the old tab running until its next save. Report the lost slot as the
 * heartbeat timeout the machine already handles: it ends the session as
 * Interrupted on this device (PRD 9.7).
 */
function reportSlotLoss(
  persistence: SessionPersistence,
  send: (event: SessionEvent) => void,
): SessionPersistence {
  return {
    start: (record) => persistence.start(record),
    async heartbeat() {
      try {
        await persistence.heartbeat();
      } catch (error) {
        if (isSlotLost(error)) send({ type: "HEARTBEAT_TIMEOUT" });
        throw error;
      }
    },
    finish: (record) => persistence.finish(record),
    settleStale: () => persistence.settleStale(),
    activeId: () => persistence.activeId(),
    abandon: (sessionId) => persistence.abandon(sessionId),
    watchSlot: (listener) => persistence.watchSlot(listener),
    watchOwnSlot: (listener) => persistence.watchOwnSlot?.(listener) ?? (() => undefined),
    dispose: () => persistence.dispose(),
  };
}

export function createSessionDeps(options: CreateSessionDepsOptions): SessionEnvironment {
  const onCloud = options.reader === "cloud";
  const ocr = options.ocr;
  const cloud = options.cloud;
  if (onCloud && (!ocr || !cloud)) {
    throw new Error("The cloud reader needs the text reader and the cloud provider.");
  }
  // On the cloud route there is no Nano: the client is never created, so no
  // on-device call can be attempted by mistake.
  const nano = onCloud ? null : (options.nano ?? createNanoClient());
  // Cloud first on every device; Nano stands in when the cloud can't answer
  // and this device has it (PRD 9.7).
  const cloudLimit = createCloudLimitStore();
  const judge =
    options.judge ??
    createJudge({
      fallback: nano ? () => Promise.resolve(createNanoJudgeModel(nano)) : null,
      onLimit: () => cloudLimit.report("judge"),
    });
  const clock = options.clock ?? createTrustedClock();
  const capture =
    options.screen ??
    createScreenCapture({
      config: options.config,
      // Without Nano the frame is a bitmap for the on-device text reader; no
      // JPEG of the screen is ever made on that route.
      read: onCloud ? "bitmap" : "jpeg",
    });
  const voice = options.voice ?? createSessionVoice();
  const notifications = options.notifications ?? createSessionNotifications();
  const pip = options.pip ?? createPipManager();
  const speech =
    options.speech ??
    createSpeechSession({
      quality: options.speechQuality,
      limitSeconds: options.spokenReplyLimitSeconds ?? DEFAULT_SPOKEN_REPLY_LIMIT_SECONDS,
    });
  const state: { goal: string; keyNames: string[] } = { goal: "", keyNames: [] };

  const sendEvent = (event: SessionEvent): void => {
    options.onEvent?.(event);
  };
  const basePersistence =
    "store" in options.persistence
      ? createSessionPersistence({
          store: options.persistence.store,
          now: () => clock.now(),
          heartbeatTimeoutMs: options.persistence.heartbeatTimeoutMs,
        })
      : options.persistence;
  const persistence = reportSlotLoss(basePersistence, sendEvent);

  capture.onShareStopped(() => {
    sendEvent({ type: "SHARE_STOPPED" });
  });
  // The machine marks the window open when open() resolves; only the close
  // comes from the window itself.
  const stopWatchingPip = pip.onClose(() => {
    sendEvent({ type: "ATTENTION_CHANGED", pipOpen: false });
  });
  // The "in progress" screen has no other way out: when the slot frees (the
  // other session finished, or its heartbeat went stale), tell the machine.
  const stopWatchingSlot = persistence.watchSlot((anotherSessionActive) => {
    sendEvent({ type: "SESSION_SLOT_CHANGED", anotherSessionActive });
  });
  // The session was ended from the dashboard in another tab (or its slot was
  // taken): end it here now, the way a lost heartbeat does, as Interrupted.
  const stopWatchingOwnSlot =
    persistence.watchOwnSlot?.(() => sendEvent({ type: "HEARTBEAT_TIMEOUT" })) ?? (() => undefined);

  const keyNames = createKeyNamesAdapter({
    nano:
      nano ??
      options.cloudKeyNames ??
      createCloudKeyNames(cloud as () => Promise<Pick<CloudAi, "generate">>),
    onPrepared: (goal, names) => {
      state.goal = goal;
      state.keyNames = [...names];
      sendEvent({ type: "KEY_NAMES_PREPARED", goal, keyNames: names });
    },
  });

  const watcher = createScreenWatcher({
    capture,
    onCloudLimit: () => cloudLimit.report("watching"),
    readFrame: nano
      ? createFrameReader(nano).read
      : createCloudFrameReader({
          ocr: ocr as OcrEngine,
          cloud: cloud as () => Promise<Pick<CloudAi, "generate">>,
          ...options.cloudReads,
        }).read,
  });

  const captions = createCaptionStore();
  // With Nano, Buddy's replies are written on the device. Without it they
  // would need the cloud, so they are fixed lines instead (PRD 9.4, 9.7).
  const buddy = nano
    ? createBuddyReplies({
        nano,
        voice,
        speaksAloud: options.speaksAloud ?? (() => true),
        captions,
      })
    : createFixedBuddyReplies();

  return {
    now: options.now ?? (() => performance.now()),
    newSessionId: options.newSessionId ?? (() => crypto.randomUUID()),
    persistence,
    judge: (input) => judge.judge(input),
    buddy,
    keyNames: {
      prepare: (goal) => keyNames.prepare(goal),
    },
    voice,
    captions,
    notifications,
    speech,
    cloudLimit,
    clock,
    screen: watcher,
    models: nano
      ? {
          ensureLoaded: () => nano.ensureLoaded(),
          reload: () => nano.reload(),
        }
      : {
          ensureLoaded: () => (ocr as OcrEngine).load(),
          async reload() {
            // A lost text reader gets a fresh worker; the models are cached.
            (ocr as OcrEngine).unload();
            try {
              await (ocr as OcrEngine).load();
              return true;
            } catch {
              return false;
            }
          },
        },
    pip,

    share: {
      async request() {
        const result = await capture.requestShare();
        if (result.kind === "cancelled") {
          sendEvent({ type: "SHARE_CANCELLED" });
        } else {
          // A wrong surface still goes as SHARE_STARTED, so the machine can
          // explain it and offer Share again.
          sendEvent({ type: "SHARE_STARTED", surface: result.surface });
        }
        return result;
      },
      onStopped: (listener) => capture.onShareStopped(listener),
    },
    setup: {
      setGoal(goal) {
        state.goal = goal;
        state.keyNames = [];
      },
      setKeyNames(names) {
        state.keyNames = [...names];
      },
      get: () => ({ goal: state.goal, keyNames: [...state.keyNames] }),
    },
    dispose() {
      stopWatchingPip();
      stopWatchingSlot();
      stopWatchingOwnSlot();
      // Removes the store's own listener and any pending stale check, so a
      // remounted session screen does not stack Firestore watchers.
      basePersistence.dispose();
      keyNames.dispose();
      capture.dispose();
      buddy.cancel();
      voice.unload();
      speech.dispose();
      pip.dispose();
      notifications.closeAll();
    },
  };
}
