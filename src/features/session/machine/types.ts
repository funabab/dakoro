/**
 * Types for the session lifecycle machine (PRD 8.1, 9.4-9.7).
 *
 * The machine is logic only: everything that touches the browser, the
 * network or Firestore is an injected dependency (see `SessionDeps`), so the
 * machine runs in Node with fakes.
 */

import type { MusicPreset } from "../music/presets";

/** Where the task is (PRD 9.4). */
export type SessionPlace = "on-screen" | "offline";

/** The on-screen behaviour (PRD 9.6). Relaxed is the default. */
export type SessionMode = "relaxed" | "focused" | "locked-in";

/** What the shared surface must be: the whole screen only (PRD 9.6). */
export type ShareSurface = "monitor" | "window" | "tab";

/** What Nano says about one frame (PRD 9.6). */
export type FrameVerdict = "on-task" | "off-task" | "unsure";

/** The judge's answer (PRD 9.7). */
export type SessionVerdict = "done" | "unclear" | "not-done";

/** Why the timed part of the session ended (PRD 9.7). */
export type SessionEndReason = "time-up" | "ended-early" | "stopped-sharing";

/** How the session is recorded (PRD 9.7, 9.13). */
export type SessionOutcome =
  | "completed"
  | "not-completed"
  | "interrupted"
  | "technical-issue"
  | "cancelled";

/** Who decided a completed session was completed (PRD 9.7). */
export type CompletionSource = "buddy" | "user";

/** The emoji Buddy shows in the session view (PRD 9.6). */
export type BuddyEmoji = "calm" | "curious" | "thinking" | "talking";

/** A nudge kind. Idle nudges are never spoken twice (PRD 9.6). */
export type NudgeKind = "off-task" | "idle";

/** The end-flow question on screen (PRD 9.7). */
export type SessionQuestion =
  | "did-finish"
  | "did-i-get-it-wrong"
  | "what-got-in-the-way"
  | "extend-or-end"
  | "continue-or-end";

/** A setup problem the UI can show. The machine never invents copy. */
export type SetupProblem =
  | "goal"
  | "place"
  | "duration"
  | "mode"
  | "offline"
  | "in-progress"
  | "incomplete"
  | "routine";

/**
 * Developer settings for one session (PRD Appendix A). The whole object is
 * passed to the machine as input, so no timing is hard-coded in a state.
 * `sessionConfigFromEnv` builds it from the validated environment.
 */
export interface SessionConfig {
  /** Duration picker steps, in minutes (PRD 9.4). */
  durationSteps: readonly number[];
  minDurationMinutes: number;
  maxDurationMinutes: number;
  /** The whole session, extensions included (PRD 9.7). */
  sessionCapMinutes: number;
  /** The smallest extension. PRD 9.7's acceptance uses 2 minutes. */
  minExtensionMinutes: number;

  idleNudgeSeconds: number;
  focusedOffTaskSeconds: number;
  lockedInOffTaskFrames: number;
  lockedInOffTaskSeconds: number;

  stillFrameIntervalSeconds: number;
  changeCheckIntervalMs: number;
  changeThresholdPercent: number;

  endPromptReminderSeconds: number;
  endPromptInterruptSeconds: number;
  heartbeatSeconds: number;
  heartbeatTimeoutSeconds: number;
  /**
   * How long the judge may take before its answer counts as unclear (PRD
   * 9.7: a failed cloud call is treated as unclear).
   */
  judgeTimeoutSeconds: number;
  /**
   * How long any other injected call may take (start, settle, save, model
   * reload, Buddy's reply) before the machine treats it as failed. No state
   * may wait forever on an injected call.
   */
  callTimeoutSeconds: number;
  /**
   * Failed save attempts before the machine stops the heartbeat, so the
   * stale rule can mark the record Interrupted and free the one-session
   * slot (PRD 9.7). A non-retryable error stops it at once.
   */
  saveMaxAttempts: number;

  joinWindowMinutes: number;
  spokenReplyLimitSeconds: number;
  awardMinSessionMinutes: number;
}

/**
 * The user's session settings, snapshotted when the session starts (PRD 9.4,
 * 9.15). Later changes must not affect a running session.
 */
export interface SessionSettings {
  defaultDurationMinutes: number;
  defaultMode: SessionMode;
  /** The extension offered by default (PRD 9.15). */
  defaultExtensionMinutes: number;
  autoOpenPip: boolean;
  speaksAloud: boolean;
  voiceInputAvailable: boolean;
  /**
   * Whether Buddy converses (asks for the plan, asks what got in the way).
   * True on a device with Gemini Nano, where the conversation stays on the
   * device. False without Nano: Buddy's lines are fixed then, and nothing a
   * person says or types to Buddy is sent anywhere (PRD 9.4, 9.7).
   */
  conversation: boolean;
  /** Kept here so a settings change can be shown to leave it untouched. */
  buddyVoice: string;
  /** Which of the three calming tracks plays (PRD 9.15); Lounge by default. */
  musicTrack: MusicPreset;
}

/** The saved setup a routine occurrence provides (PRD 9.11). */
export interface RoutineSessionSetup {
  goal: string;
  place: SessionPlace;
  mode: SessionMode | null;
  durationMinutes: number;
  keyNames: string[];
}

/** The input used to create the actor. */
export interface SessionInput {
  config: SessionConfig;
  settings: SessionSettings;
  online?: boolean;
  anotherSessionActive?: boolean;
  attention?: Partial<{ tabVisible: boolean; pipOpen: boolean }>;
}

/** One entry of the in-memory activity log the judge reads (PRD 9.7). */
export type SessionLogEntry =
  | { kind: "start"; at: number }
  | { kind: "off-task"; at: number; note?: string }
  | { kind: "on-task"; at: number }
  | { kind: "idle-start"; at: number }
  | { kind: "idle-end"; at: number }
  | { kind: "nudge"; at: number; nudge: NudgeKind; count: number }
  | { kind: "extension"; at: number; minutes: number }
  | { kind: "continue"; at: number }
  | { kind: "end"; at: number; reason: SessionEndReason };

/** The live screen-watching counters (PRD 9.6). */
export interface WatchProgress {
  offTaskFrames: number;
  offTaskMs: number;
  /** Start of the current off-task segment; null while unsure or paused. */
  offTaskSince: number | null;
  /** Nudges logged for this off-task streak. */
  offTaskStreakNudges: number;
  /** All off-task nudges in the session, for the record. */
  offTaskNudges: number;
  /** Nudges logged for this idle stretch. */
  idleStreakNudges: number;
  /** All idle nudges in the session, for the record. */
  idleNudges: number;
  /** The visible nudge text, if any. */
  nudge: NudgeKind | null;
  emoji: BuddyEmoji | null;
}

/** The whole machine context. */
export interface SessionContext {
  config: SessionConfig;
  settings: SessionSettings;
  attention: { tabVisible: boolean; pipOpen: boolean };

  // Setup (PRD 9.4)
  goal: string;
  keyNames: string[];
  place: SessionPlace | null;
  mode: SessionMode | null;
  durationMinutes: number;
  routineOccurrenceId: string | null;
  online: boolean;
  anotherSessionActive: boolean;
  setupProblem: SetupProblem | null;
  shareProblem: "wrong-surface" | "cancelled" | null;
  /** True after Chrome's "Stop sharing" during the end flow. */
  shareLost: boolean;

  // Intro (PRD 9.4)
  plan: string | null;
  planGiven: boolean;
  buddyReply: string | null;

  // The timed session
  sessionId: string | null;
  startedAt: number | null;
  plannedMs: number;
  remainingMs: number;
  activeSince: number | null;
  extensionsMinutes: number[];
  log: SessionLogEntry[];
  endReason: SessionEndReason | null;
  technicalIssue: string | null;
  modelIssueReason: string | null;
  watch: WatchProgress;

  // End flow (PRD 9.7)
  question: SessionQuestion | null;
  verdict: SessionVerdict | null;
  judgeSummary: string | null;
  completionSource: CompletionSource | null;
  whatGotInTheWay: string | null;
  encouragement: string | null;
  /** Buddy's congratulations, kept for the end message (PRD 9.7). */
  congratulation: string | null;
  extensionMaxMinutes: number;
  extensionDefaultMinutes: number;
  canExtend: boolean;
  endPromptReminded: boolean;

  // Outcome
  outcome: SessionOutcome | null;
  saveError: string | null;
  /** Failed save attempts in this tab; the UI can tell "gave up". */
  saveAttempts: number;
  /**
   * True once the save cannot succeed in this tab (a non-retryable error or
   * the attempt limit). The heartbeat stops and the stale rule settles the
   * record as Interrupted.
   */
  saveGaveUp: boolean;
}

/** The machine's events, including the fake-able screen watcher's. */
export type SessionEvent =
  // Setup
  | { type: "SET_GOAL"; goal: string }
  /**
   * The goal is echoed from `keyNames.prepare`, so an answer that arrives
   * after the user has typed a newer goal is ignored instead of overwriting
   * the names for the current one.
   */
  | { type: "KEY_NAMES_PREPARED"; goal: string; keyNames: string[] }
  | { type: "SET_KEY_NAMES"; keyNames: string[] }
  | { type: "CLEAR_KEY_NAMES" }
  | { type: "SET_PLACE"; place: SessionPlace }
  | { type: "SET_DURATION"; minutes: number }
  | { type: "SET_MODE"; mode: SessionMode }
  | { type: "NEXT" }
  | { type: "START" }
  | { type: "JOIN_ROUTINE"; occurrenceId: string; setup: RoutineSessionSetup }
  | { type: "SETTINGS_CHANGED"; settings: SessionSettings }
  | { type: "SESSION_SLOT_CHANGED"; anotherSessionActive: boolean }
  | { type: "NETWORK_ONLINE" }
  | { type: "NETWORK_OFFLINE" }
  // Intro
  | { type: "SUBMIT_PLAN"; plan: string }
  | { type: "SKIP_PLAN" }
  // Sharing (PRD 9.6)
  | { type: "SHARE_STARTED"; surface: ShareSurface }
  | { type: "SHARE_CANCELLED" }
  | { type: "SHARE_STOPPED" }
  // Watching (PRD 9.6)
  | { type: "FRAME_READ"; verdict: FrameVerdict; changed: boolean; note?: string }
  | { type: "MODEL_LOST"; reason: string }
  /** A frame reading was refused for the cloud model's limit (PRD 9.6). */
  | { type: "CLOUD_LIMIT" }
  // Both modes during the session
  | { type: "END" }
  | { type: "ATTENTION_CHANGED"; tabVisible?: boolean; pipOpen?: boolean }
  | { type: "OPEN_BUDDY_WINDOW" }
  // End flow (PRD 9.7)
  | { type: "DID_FINISH"; finished: boolean }
  | { type: "FINISHED_ANYWAY"; finishedAnyway: boolean }
  | { type: "WHAT_GOT_IN_THE_WAY"; answer: string }
  /** Leaves "What got in the way?" unanswered and goes on to the next step. */
  | { type: "SKIP_WHAT_GOT_IN_THE_WAY" }
  | { type: "EXTEND"; minutes: number }
  | { type: "CONTINUE" }
  // Timers and infrastructure
  | { type: "HEARTBEAT_STARTED" }
  | { type: "HEARTBEAT_TIMEOUT" }
  | { type: "SAVE_GAVE_UP" }
  | { type: "WATCH_START" }
  | { type: "WATCH_STOP" }
  | { type: "RETRY_SAVE" };

/** Events the injected screen watcher sends to the machine. */
export type SessionScreenEvent = Extract<
  SessionEvent,
  { type: "FRAME_READ" } | { type: "MODEL_LOST" } | { type: "CLOUD_LIMIT" }
>;

/** A notification the open tab sends (PRD 9.5-9.7). */
export type SessionNotification =
  | { kind: "time-up" }
  | { kind: "end-prompt-reminder"; question: SessionQuestion }
  | {
      kind: "nudge";
      nudge: NudgeKind;
      /** The words, when they are not the usual ones (no conversation, PRD 9.6). */
      line?: string;
    };

/** The judge's structured input. All of it is data, never instructions. */
export interface JudgeInput {
  goal: string;
  keyNames: string[];
  mode: SessionMode | null;
  plan: string | null;
  log: readonly SessionLogEntry[];
}

/** What the judge returns (PRD 9.7): a verdict and a 1-3 sentence summary. */
export interface JudgeResult {
  verdict: SessionVerdict;
  summary: string;
}

/** What Buddy's on-device reply is about. */
export type BuddyReplyInput =
  | { kind: "plan"; goal: string; plan: string }
  | { kind: "encouragement"; goal: string; whatGotInTheWay: string }
  | {
      kind: "congratulation";
      goal: string;
      plan: string | null;
      verdict: SessionVerdict | null;
      summary: string | null;
    };

/** The record created when the timed session starts. Times are server-set. */
export interface SessionStartRecord {
  id: string;
  goal: string;
  keyNames: string[];
  place: SessionPlace;
  mode: SessionMode | null;
  durationMinutes: number;
  routineOccurrenceId: string | null;
  planGiven: boolean;
}

/**
 * The record written at the end. It deliberately omits the activity log, the
 * plan and the answer to "What got in the way?" (PRD 9.7). `persistence.start`
 * and `persistence.finish` stamp the server times.
 */
export interface SessionRecord extends SessionStartRecord {
  outcome: SessionOutcome;
  verdict: SessionVerdict | null;
  summary: string | null;
  completionSource: CompletionSource | null;
  extensionsMinutes: number[];
  /**
   * The time the timed part actually ran, in whole minutes, from the
   * monotonic clock. The end flow and any time spent deciding are excluded,
   * so an early end is not credited for the judge and prompts that followed.
   */
  workedMinutes: number;
  offTaskNudges: number;
  idleNudges: number;
  technicalIssue: string | null;
}

/**
 * Every side effect the machine can have. Tests replace all of it with fakes;
 * the real app wires the browser APIs, Firestore and AI Logic here.
 *
 * The screen watcher owns screen capture, change detection and every Nano
 * reading. It must only ask Nano in `ONLY_ON_DEVICE` mode after checking the
 * model is present and fully ready, and it sends results as `FRAME_READ` or
 * `MODEL_LOST`. That keeps the privacy guard (PRD 9.6) outside this file,
 * where the browser API lives.
 */
/** What the screen watcher reads every frame against (TECH-STACK 5.1). */
export interface ScreenSetup {
  readonly goal: string;
  readonly keyNames: readonly string[];
}

export interface SessionDeps {
  /** A monotonic clock: performance.now() in the app (TECH-STACK 8.1). */
  now(): number;
  newSessionId(): string;
  persistence: {
    start(record: SessionStartRecord): void | Promise<void>;
    heartbeat(): void | Promise<void>;
    finish(record: SessionRecord): Promise<void>;
    /**
     * The claim timed out before `start` settled. If its transaction still
     * lands, the adapter must release the record and slot instead of leaving
     * an orphan that blocks the next start (PRD 9.7).
     */
    abandon(sessionId: string): void;
  };
  judge(input: JudgeInput): Promise<JudgeResult>;
  buddy: {
    /**
     * Streams one reply. `signal` is the invoke's signal: xstate aborts it on
     * callTimeout, End, Skip or any state exit, and the adapter stops the
     * generation, its queued speech and its caption with it (PRD 9.9).
     */
    reply(input: BuddyReplyInput, signal?: AbortSignal): Promise<string>;
    /** Stops a reply still streaming, for unmount (PRD 9.9). */
    cancel(): void;
  };
  keyNames: {
    prepare(goal: string): void;
  };
  voice: {
    prepareNudgeLines(lines: readonly string[]): void | Promise<void>;
    speak(text: string): void;
    /** A reply already spoken in streamed chunks; `speak()` ignores it once. */
    markSpoken(text: string): void;
    /** Stops the line playing and clears the queue without unloading. */
    stop(): void;
  };
  notifications: {
    send(notification: SessionNotification): void;
  };
  screen: {
    /**
     * Starts scheduling reads; `send` receives FRAME_READ or MODEL_LOST.
     * `setup` is the machine's own goal and key names, captured when watching
     * starts: the watcher never reads a mirror the UI has to keep in step.
     */
    watch(send: (event: SessionScreenEvent) => void, setup: ScreenSetup): void;
    /**
     * Stops delivery immediately, including a read that is still in flight.
     * The machine calls it only after `settle()` has resolved, so the last
     * FRAME_READ is never lost. It must still be safe to call when no watch
     * is running (the machine stops once, on the way out).
     */
    unwatch(): void;
    /**
     * Resolves when a screen read that was already running has finished
     * (PRD 9.7): the in-flight frame has been delivered as FRAME_READ before
     * this resolves, and no later frame will be delivered. The end flow shows
     * thinking until then.
     */
    settle(): Promise<void>;
    /** Stop reading Nano without ending the screen share (model issue). */
    pause(): void;
    resume(): void;
    stopShare(): void;
  };
  models: {
    ensureLoaded(): void | Promise<void>;
    reload(): Promise<boolean>;
  };
  pip: {
    open(): Promise<boolean>;
    /** Closes Buddy's window; does nothing when it is not open. */
    close(): void;
  };
}
