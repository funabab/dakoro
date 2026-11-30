import { vi } from "vitest";
import { createActor, matchesState, SimulatedClock } from "xstate";
import {
  DEFAULT_SESSION_CONFIG,
  DEFAULT_SESSION_SETTINGS,
} from "~/features/session/machine/config";
import { createSessionMachine } from "~/features/session/machine/machine";
import type {
  BuddyReplyInput,
  JudgeInput,
  JudgeResult,
  ScreenSetup,
  SessionConfig,
  SessionDeps,
  SessionNotification,
  SessionPlace,
  SessionRecord,
  SessionScreenEvent,
  SessionSettings,
  SessionStartRecord,
  ShareSurface,
} from "~/features/session/machine/types";

/**
 * Fakes for everything the machine touches, so the whole lifecycle runs in
 * Node. Tests read the spies and can replace any answer.
 */
export function createFakeSessionDeps(now: () => number) {
  let emitScreen: ((event: SessionScreenEvent) => void) | null = null;
  let sessionCounter = 0;

  const judge = vi.fn(
    async (_input: JudgeInput): Promise<JudgeResult> => ({
      verdict: "done",
      summary: "Worked through the lesson.",
    }),
  );
  const buddyReply = vi.fn(
    async (input: BuddyReplyInput, _signal?: AbortSignal): Promise<string> => {
      if (input.kind === "congratulation") return "Well done, you finished.";
      if (input.kind === "encouragement") return "That's okay. You can try again.";
      return "Nice plan.";
    },
  );
  const persistenceStart = vi.fn(async (_record: SessionStartRecord): Promise<void> => undefined);
  const persistenceHeartbeat = vi.fn(async (): Promise<void> => undefined);
  const persistenceFinish = vi.fn(async (_record: SessionRecord): Promise<void> => undefined);
  const persistenceAbandon = vi.fn((_sessionId: string): void => undefined);
  const keyNamesPrepare = vi.fn((_goal: string): void => undefined);
  const prepareNudgeLines = vi.fn(async (_lines: readonly string[]): Promise<void> => undefined);
  const speak = vi.fn((_text: string): void => undefined);
  const markSpoken = vi.fn((_text: string): void => undefined);
  const stopVoice = vi.fn((): void => undefined);
  const buddyCancel = vi.fn((): void => undefined);
  const notify = vi.fn((_notification: SessionNotification): void => undefined);
  const screenWatch = vi.fn(
    (send: (event: SessionScreenEvent) => void, _setup: ScreenSetup): void => {
      emitScreen = send;
    },
  );
  // The contract: unwatch stops delivery at once. The machine only calls it
  // after settle has resolved, so an in-flight frame is never dropped.
  const screenUnwatch = vi.fn((): void => {
    emitScreen = null;
  });
  const screenSettle = vi.fn(async (): Promise<void> => undefined);
  const screenPause = vi.fn((): void => undefined);
  const screenResume = vi.fn((): void => undefined);
  const stopShare = vi.fn((): void => undefined);
  const ensureLoaded = vi.fn(async (): Promise<void> => undefined);
  const reloadModel = vi.fn(async (): Promise<boolean> => true);
  const pipOpen = vi.fn(async (): Promise<boolean> => true);
  const pipClose = vi.fn();

  const deps: SessionDeps = {
    now,
    newSessionId: () => `session-${++sessionCounter}`,
    persistence: {
      start: persistenceStart,
      heartbeat: persistenceHeartbeat,
      finish: persistenceFinish,
      abandon: persistenceAbandon,
    },
    judge,
    buddy: { reply: buddyReply, cancel: buddyCancel },
    keyNames: { prepare: keyNamesPrepare },
    voice: { prepareNudgeLines, speak, markSpoken, stop: stopVoice },
    notifications: { send: notify },
    screen: {
      watch: screenWatch,
      unwatch: screenUnwatch,
      settle: screenSettle,
      pause: screenPause,
      resume: screenResume,
      stopShare,
    },
    models: { ensureLoaded, reload: reloadModel },
    pip: { open: pipOpen, close: pipClose },
  };

  return {
    deps,
    emitScreen: (event: SessionScreenEvent) => {
      if (!emitScreen) throw new Error("The screen watcher is not running");
      emitScreen(event);
    },
    spies: {
      judge,
      buddyReply,
      buddyCancel,
      persistenceStart,
      persistenceHeartbeat,
      persistenceFinish,
      persistenceAbandon,
      keyNamesPrepare,
      prepareNudgeLines,
      speak,
      markSpoken,
      stopVoice,
      notify,
      screenWatch,
      screenUnwatch,
      screenSettle,
      screenPause,
      screenResume,
      stopShare,
      ensureLoaded,
      reloadModel,
      pipOpen,
      pipClose,
    },
  };
}

/** Lets promise actors (judge, Buddy's reply, save, PiP) settle. */
export async function settle(): Promise<void> {
  for (let i = 0; i < 8; i += 1) await Promise.resolve();
}

export interface TestSessionOptions {
  config?: Partial<SessionConfig>;
  settings?: Partial<SessionSettings>;
  online?: boolean;
  anotherSessionActive?: boolean;
  attention?: Partial<{ tabVisible: boolean; pipOpen: boolean }>;
}

export function createTestSession(options: TestSessionOptions = {}) {
  const clock = new SimulatedClock();
  const fake = createFakeSessionDeps(() => clock.now());
  const config: SessionConfig = { ...DEFAULT_SESSION_CONFIG, ...options.config };
  const settings: SessionSettings = { ...DEFAULT_SESSION_SETTINGS, ...options.settings };
  const actor = createActor(createSessionMachine(fake.deps), {
    clock,
    input: {
      config,
      settings,
      online: options.online ?? true,
      anotherSessionActive: options.anotherSessionActive ?? false,
      attention: options.attention,
    },
  });
  actor.start();
  return { actor, clock, config, settings, ...fake };
}

export type TestSession = ReturnType<typeof createTestSession>;

export interface BeginSessionOptions {
  goal?: string;
  /** Key names as if Nano had prepared them before Start. */
  keyNames?: readonly string[];
  place?: SessionPlace;
  minutes?: number;
  mode?: SessionSettings["defaultMode"];
  /** A null plan skips the plan turn. */
  plan?: string | null;
  /** null stops at the Share screen; "cancel" cancels it; a surface shares it. */
  share?: ShareSurface | "cancel" | null;
}

/**
 * Walks setup, intro and (for on-screen) sharing until the session is
 * watching or offline. Tests that need to stop at a prompt use the raw events.
 */
export async function beginSession(
  session: Pick<TestSession, "actor" | "settings">,
  options: BeginSessionOptions = {},
): Promise<void> {
  const place = options.place ?? "on-screen";
  const mode = options.mode ?? session.settings.defaultMode;
  const goal = options.goal ?? "Finish lesson 4";
  session.actor.send({ type: "SET_GOAL", goal });
  if (options.keyNames !== undefined) {
    session.actor.send({ type: "KEY_NAMES_PREPARED", goal, keyNames: [...options.keyNames] });
  }
  session.actor.send({ type: "SET_PLACE", place });
  session.actor.send({ type: "SET_DURATION", minutes: options.minutes ?? 25 });
  session.actor.send({ type: "SET_MODE", mode });
  session.actor.send({ type: "START" });
  await settle();

  if (options.plan != null) {
    session.actor.send({ type: "SUBMIT_PLAN", plan: options.plan });
  } else {
    session.actor.send({ type: "SKIP_PLAN" });
  }
  await settle();

  // PRD 9.5: an offline session waits for the user's Start after the intro.
  // Most tests want the timer running, so the harness clicks it. A test that
  // holds the reply open sends START itself once the state reaches `ready`.
  if (place === "offline") {
    session.actor.send({ type: "START" });
    await settle();
  }

  if (place === "on-screen" && options.share !== null) {
    if (options.share === "cancel") {
      session.actor.send({ type: "SHARE_CANCELLED" });
    } else {
      session.actor.send({ type: "SHARE_STARTED", surface: options.share ?? "monitor" });
    }
    await settle();
  }
}

/** True when the lifecycle is in `state` (partial parallel-state match). */
export function inLifecycle(actor: TestSession["actor"], state: string): boolean {
  return matchesState({ phases: { lifecycle: state } }, actor.getSnapshot().value);
}

/** True when the lifecycle child `parent` is in `child`. */
export function inLifecycleChild(
  actor: TestSession["actor"],
  parent: string,
  child: string,
): boolean {
  return matchesState({ phases: { lifecycle: { [parent]: child } } }, actor.getSnapshot().value);
}

/** True while the setup wizard is on `step`. */
export function inSetupStep(actor: TestSession["actor"], step: string): boolean {
  return matchesState(
    { phases: { lifecycle: { setup: { form: step } } } },
    actor.getSnapshot().value,
  );
}

/** True while setup is blocked in `offline` or `inProgress`. */
export function inSetupBlocked(actor: TestSession["actor"], state: string): boolean {
  return matchesState({ phases: { lifecycle: { setup: state } } }, actor.getSnapshot().value);
}

/** True when the ending is in `state` (judging, awaiting, encouraging...). */
export function inEnding(actor: TestSession["actor"], state: string): boolean {
  return matchesState({ phases: { lifecycle: { ending: state } } }, actor.getSnapshot().value);
}

/** True when the ending's awaiting prompt is active or reminded. */
export function inAwaiting(actor: TestSession["actor"], state: string): boolean {
  return matchesState(
    { phases: { lifecycle: { ending: { awaiting: state } } } },
    actor.getSnapshot().value,
  );
}

/** Clicks End on the first Share screen; no session record is written. */
export function cancelAtShare(session: TestSession): void {
  session.actor.send({ type: "END" });
}
