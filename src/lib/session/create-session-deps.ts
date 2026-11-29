import type { SessionConfig, SessionDeps, SessionEvent } from "~/app/session/machine/types";
import { createBuddyReplies } from "./buddy";
import { createFrameReader } from "./frame-reader";
import { createJudge, type JudgeAdapter } from "./judge";
import { createKeyNamesAdapter } from "./key-names";
import { createNanoClient, type NanoClient } from "./nano";
import { createScreenCapture, type ScreenCapture, type ShareStartResult } from "./screen";
import { createScreenWatcher } from "./screen-watcher";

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
 * `persistence` is required: the Firestore adapter is separate work. Voice,
 * notifications and the PiP window have quiet defaults until their adapters
 * land, so a session never crashes when one is missing.
 */
export interface SessionEnvironment extends SessionDeps {
  share: {
    /** Call straight from the Share click: the picker needs activation. */
    request(): Promise<ShareStartResult>;
    /** Fires when Chrome's Stop sharing ends the share. */
    onStopped(listener: () => void): () => void;
  };
  setup: {
    /** Keeps the watcher's goal current; clears key names like SET_GOAL does. */
    setGoal(goal: string): void;
    setKeyNames(keyNames: readonly string[]): void;
    get(): { readonly goal: string; readonly keyNames: readonly string[] };
  };
  dispose(): void;
}

export interface CreateSessionDepsOptions {
  config: WatchConfig;
  persistence: SessionDeps["persistence"];
  nano?: NanoClient;
  judge?: JudgeAdapter;
  screen?: ScreenCapture;
  voice?: SessionDeps["voice"];
  notifications?: SessionDeps["notifications"];
  pip?: SessionDeps["pip"];
  now?: () => number;
  newSessionId?: () => string;
  /** The UI's way into the actor: KEY_NAMES_PREPARED and SHARE_STOPPED. */
  onEvent?: (event: SessionEvent) => void;
}

function noopVoice(): SessionDeps["voice"] {
  return {
    prepareNudgeLines: () => undefined,
    speak: () => undefined,
  };
}

export function createSessionDeps(options: CreateSessionDepsOptions): SessionEnvironment {
  const nano = options.nano ?? createNanoClient();
  const judge = options.judge ?? createJudge();
  const capture =
    options.screen ??
    createScreenCapture({
      config: options.config,
    });
  const state: { goal: string; keyNames: string[] } = { goal: "", keyNames: [] };

  const sendEvent = (event: SessionEvent): void => {
    options.onEvent?.(event);
  };

  capture.onShareStopped(() => {
    sendEvent({ type: "SHARE_STOPPED" });
  });

  const keyNames = createKeyNamesAdapter({
    nano,
    onPrepared: (goal, names) => {
      state.goal = goal;
      state.keyNames = [...names];
      sendEvent({ type: "KEY_NAMES_PREPARED", goal, keyNames: names });
    },
  });

  const watcher = createScreenWatcher({
    capture,
    readFrame: createFrameReader(nano).read,
  });

  const buddy = createBuddyReplies({ nano });

  return {
    now: options.now ?? (() => performance.now()),
    newSessionId: options.newSessionId ?? (() => crypto.randomUUID()),
    persistence: options.persistence,
    judge: (input) => judge.judge(input),
    buddy,
    keyNames: {
      prepare: (goal) => keyNames.prepare(goal),
    },
    voice: options.voice ?? noopVoice(),
    notifications: options.notifications ?? { send: () => undefined },
    screen: watcher,
    models: {
      ensureLoaded: () => nano.ensureLoaded(),
      reload: () => nano.reload(),
    },
    pip: options.pip ?? { open: async () => false },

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
      keyNames.dispose();
      capture.dispose();
    },
  };
}
