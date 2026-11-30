import { assign, enqueueActions, fromCallback, fromPromise, raise, setup } from "xstate";
import {
  canOfferExtension,
  clampDuration,
  defaultExtensionMinutes,
  extensionLimitMinutes,
  isDurationAllowed,
  isExtensionAllowed,
  minutesToMs,
  modeNudges,
} from "./config";
import {
  ALL_QUIET_NUDGE_LINES,
  CLOUD_LIMIT_LINE,
  COULD_NOT_CONFIRM_LINE,
  FALLBACK_REPLIES,
  NUDGE_LINES,
  nudgeLine,
  nudgeTurn,
  QUESTION_LINES,
} from "./messages";
import { toSessionRecord, toSessionStartRecord } from "./record";
import { judgeResultSchema } from "./schemas";
import type {
  BuddyReplyInput,
  JudgeInput,
  JudgeResult,
  ScreenSetup,
  SessionContext,
  SessionDeps,
  SessionEvent,
  SessionInput,
  SessionQuestion,
  SessionRecord,
  SessionStartRecord,
  SessionVerdict,
  WatchProgress,
} from "./types";
import {
  applyFrame,
  beginIdle,
  createWatchProgress,
  endIdle,
  type NudgeEffect,
  repeatIdle,
} from "./watching";

type EventOf<T extends SessionEvent["type"]> = Extract<SessionEvent, { type: T }>;

const ALL_NUDGE_LINES = Object.values(NUDGE_LINES);

/** XState's done event is not part of the machine's event union. */
function outputOf<T>(event: SessionEvent): T {
  return (event as unknown as { output: T }).output;
}

function errorOf(event: SessionEvent): unknown {
  return (event as unknown as { error?: unknown }).error;
}

/**
 * Firestore codes a retry cannot fix: the rules rejected the write, or the
 * record itself is invalid. Everything else (offline, rate limit, App Check)
 * is worth retrying.
 */
const NON_RETRYABLE_SAVE_CODES = new Set(["permission-denied", "invalid-argument"]);

function isRetryableSaveError(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("code" in error)) return true;
  const { code } = error as { code?: unknown };
  return typeof code !== "string" || !NON_RETRYABLE_SAVE_CODES.has(code);
}

function questionLine(question: SessionQuestion, context: SessionContext): string {
  if (question === "did-finish" && context.verdict === "unclear") {
    return `${COULD_NOT_CONFIRM_LINE} ${QUESTION_LINES[question]}`;
  }
  if (question === "did-i-get-it-wrong" && context.judgeSummary !== null) {
    return `${context.judgeSummary} ${QUESTION_LINES[question]}`;
  }
  return QUESTION_LINES[question];
}

function questionUpdate(
  question: SessionQuestion,
  context: SessionContext,
): Partial<SessionContext> {
  if (question === "extend-or-end") {
    const plannedMinutes = context.plannedMs / 60_000;
    const limit = extensionLimitMinutes(plannedMinutes, context.config);
    return {
      question,
      endPromptReminded: false,
      canExtend: canOfferExtension(plannedMinutes, context.config),
      extensionMaxMinutes: limit,
      extensionDefaultMinutes: defaultExtensionMinutes(
        context.settings.defaultExtensionMinutes,
        plannedMinutes,
        context.config,
      ),
    };
  }
  if (question === "continue-or-end") {
    return {
      question,
      endPromptReminded: false,
      canExtend: false,
      extensionMaxMinutes: 0,
      extensionDefaultMinutes: 0,
    };
  }
  return { question, endPromptReminded: false };
}

/** Drops the streak but keeps the session's nudge totals. */
function resetStreak(watch: WatchProgress, mode: SessionContext["mode"]): WatchProgress {
  return {
    ...watch,
    offTaskFrames: 0,
    offTaskMs: 0,
    offTaskSince: null,
    offTaskStreakNudges: 0,
    idleStreakNudges: 0,
    nudge: null,
    emoji: mode === null ? null : "calm",
  };
}

function judgeInput(context: SessionContext): JudgeInput {
  return {
    goal: context.goal,
    keyNames: [...context.keyNames],
    mode: context.place === "on-screen" ? context.mode : null,
    plan: context.plan,
    log: context.log,
  };
}

function initialContext(input: SessionInput): SessionContext {
  // PRD 9.4: the settings snapshot is taken here, before the intro. Changes
  // after setup are ignored for this session; they apply to the next one.
  const durationMinutes = clampDuration(input.settings.defaultDurationMinutes, input.config);
  return {
    config: input.config,
    settings: input.settings,
    attention: {
      tabVisible: input.attention?.tabVisible ?? true,
      pipOpen: input.attention?.pipOpen ?? false,
    },
    goal: "",
    keyNames: [],
    place: null,
    mode: input.settings.defaultMode,
    durationMinutes,
    routineOccurrenceId: null,
    online: input.online ?? true,
    anotherSessionActive: input.anotherSessionActive ?? false,
    setupProblem: null,
    shareProblem: null,
    shareLost: false,
    plan: null,
    planGiven: false,
    buddyReply: null,
    sessionId: null,
    startedAt: null,
    plannedMs: 0,
    remainingMs: 0,
    activeSince: null,
    extensionsMinutes: [],
    log: [],
    endReason: null,
    technicalIssue: null,
    modelIssueReason: null,
    watch: createWatchProgress(input.settings.defaultMode),
    question: null,
    verdict: null,
    judgeSummary: null,
    completionSource: null,
    whatGotInTheWay: null,
    encouragement: null,
    congratulation: null,
    extensionMaxMinutes: 0,
    extensionDefaultMinutes: 0,
    canExtend: false,
    endPromptReminded: false,
    outcome: null,
    saveError: null,
    saveAttempts: 0,
    saveGaveUp: false,
  };
}

/**
 * Builds the machine for one session. The dependencies are closed over, so
 * the returned machine runs in Node with fakes; the developer config and the
 * user's settings arrive as the actor's input.
 */
export function createSessionMachine(deps: SessionDeps) {
  const playNudgeEffects = (
    context: SessionContext,
    effects: NudgeEffect[],
    watch: SessionContext["watch"],
  ) => {
    for (const effect of effects) {
      if (effect.line === null) continue;
      // The watching rules decide when; the words depend on whether Buddy
      // converses on this device (PRD 9.6).
      const conversation = context.settings.conversation;
      const line = nudgeLine(effect.nudge, conversation, nudgeTurn(watch));
      if (context.settings.speaksAloud) deps.voice.speak(line);
      if (!context.attention.pipOpen) {
        deps.notifications.send(
          conversation
            ? { kind: "nudge", nudge: effect.nudge }
            : { kind: "nudge", nudge: effect.nudge, line },
        );
      }
    }
  };

  return setup({
    types: {
      context: {} as SessionContext,
      events: {} as SessionEvent,
      input: {} as SessionInput,
    },
    guards: {
      goalValid: ({ context }) => context.goal.trim().length > 0,
      keyNamesForCurrentGoal: ({ context, event }) =>
        context.goal.trim().length > 0 &&
        (event as EventOf<"KEY_NAMES_PREPARED">).goal === context.goal,
      placeSelected: ({ context }) => context.place !== null,
      durationAllowed: ({ context }) => isDurationAllowed(context.durationMinutes, context.config),
      eventDurationAllowed: ({ context, event }) =>
        isDurationAllowed((event as EventOf<"SET_DURATION">).minutes, context.config),
      durationAllowedAndOnScreen: ({ context }) =>
        isDurationAllowed(context.durationMinutes, context.config) && context.place === "on-screen",
      modeSelected: ({ context }) => context.mode !== null,
      setupComplete: ({ context }) =>
        context.goal.trim().length > 0 &&
        context.place !== null &&
        isDurationAllowed(context.durationMinutes, context.config) &&
        (context.place === "offline" || context.mode !== null),
      startBlockedOffline: ({ context }) => !context.online,
      startBlockedBySession: ({ context }) => context.anotherSessionActive,
      noActiveSession: ({ event }) =>
        !(event as EventOf<"SESSION_SLOT_CHANGED">).anotherSessionActive,
      routineSetupValid: ({ event }) => {
        const { setup: routine } = event as EventOf<"JOIN_ROUTINE">;
        return (
          routine.goal.trim().length > 0 &&
          Number.isInteger(routine.durationMinutes) &&
          routine.durationMinutes > 0 &&
          (routine.place === "offline" || routine.mode !== null)
        );
      },
      onScreen: ({ context }) => context.place === "on-screen",
      onScreenWithLostShare: ({ context }) => context.place === "on-screen" && context.shareLost,
      offlinePlace: ({ context }) => context.place === "offline",
      wholeScreenShared: ({ event }) => (event as EventOf<"SHARE_STARTED">).surface === "monitor",
      frameChanged: ({ event }) => (event as EventOf<"FRAME_READ">).changed,
      nudgesEnabled: ({ context }) =>
        context.place === "on-screen" && context.mode !== null && modeNudges(context.mode),
      modelReloaded: ({ event }) => outputOf<boolean>(event) === true,
      judgeDone: ({ event }) => outputOf<JudgeResult>(event).verdict === "done",
      judgeUnclear: ({ event }) => outputOf<JudgeResult>(event).verdict === "unclear",
      planNotBlank: ({ context, event }) =>
        context.settings.conversation && (event as EventOf<"SUBMIT_PLAN">).plan.trim().length > 0,
      // A device without Gemini Nano: nothing a person says to Buddy may go
      // to the cloud, so Buddy asks nothing that needs an answer in words.
      noConversation: ({ context }) => !context.settings.conversation,
      didFinishNoQuiet: ({ context, event }) =>
        !context.settings.conversation &&
        context.question === "did-finish" &&
        !(event as EventOf<"DID_FINISH">).finished,
      finishedAnywayNoQuiet: ({ context, event }) =>
        !context.settings.conversation &&
        context.question === "did-i-get-it-wrong" &&
        !(event as EventOf<"FINISHED_ANYWAY">).finishedAnyway,
      didFinishYes: ({ context, event }) =>
        context.question === "did-finish" && (event as EventOf<"DID_FINISH">).finished,
      didFinishNo: ({ context, event }) =>
        context.question === "did-finish" && !(event as EventOf<"DID_FINISH">).finished,
      finishedAnywayYes: ({ context, event }) =>
        context.question === "did-i-get-it-wrong" &&
        (event as EventOf<"FINISHED_ANYWAY">).finishedAnyway,
      finishedAnywayNo: ({ context, event }) =>
        context.question === "did-i-get-it-wrong" &&
        !(event as EventOf<"FINISHED_ANYWAY">).finishedAnyway,
      whatGotInTheWayAsked: ({ context }) => context.question === "what-got-in-the-way",
      whatGotInTheWayAnswer: ({ context, event }) =>
        context.settings.conversation &&
        context.question === "what-got-in-the-way" &&
        (event as EventOf<"WHAT_GOT_IN_THE_WAY">).answer.trim().length > 0,
      extensionOffered: ({ context, event }) => {
        if (context.question !== "extend-or-end" || !context.canExtend) return false;
        return isExtensionAllowed(
          (event as EventOf<"EXTEND">).minutes,
          context.plannedMs / 60_000,
          context.config,
        );
      },
      continueOfferedOnScreen: ({ context }) =>
        context.question === "continue-or-end" && context.place === "on-screen",
      continueOfferedOffline: ({ context }) =>
        context.question === "continue-or-end" && context.place === "offline",
      sessionStarted: ({ context }) => context.sessionId !== null,
      saveFailed: ({ context }) => context.saveError !== null,
    },
    actors: {
      /**
       * The screen watcher as a callback actor: it lives while the `screen`
       * region is active, so stopping the machine (a tab unmount) runs the
       * cleanup and calls unwatch. The lifecycle raises WATCH_START/WATCH_STOP
       * instead of calling the screen directly.
       */
      watchScreen: fromCallback<SessionEvent, ScreenSetup>(({ sendBack, input }) => {
        deps.screen.watch((event) => sendBack(event), input);
        return () => deps.screen.unwatch();
      }),
      judge: fromPromise<JudgeResult, JudgeInput>(async ({ input }) => {
        const result = await deps.judge(input);
        return judgeResultSchema.parse(result);
      }),
      // The signal aborts when the invoke stops, on a timeout or any state
      // exit, so the adapter never keeps talking after the machine moves on.
      buddyReply: fromPromise<string, BuddyReplyInput>(({ input, signal }) =>
        deps.buddy.reply(input, signal),
      ),
      reloadModel: fromPromise<boolean, void>(() => deps.models.reload()),
      settleScreen: fromPromise<void, void>(() => deps.screen.settle()),
      startSession: fromPromise<void, SessionStartRecord>(({ input }) =>
        Promise.resolve(deps.persistence.start(input)),
      ),
      saveSession: fromPromise<void, SessionRecord>(({ input }) => deps.persistence.finish(input)),
    },
    delays: {
      untilTimeUp: ({ context }) => Math.max(0, context.remainingMs),
      idle: ({ context }) => context.config.idleNudgeSeconds * 1000,
      idleRepeat: ({ context }) => context.config.idleNudgeSeconds * 1000,
      heartbeat: ({ context }) => context.config.heartbeatSeconds * 1000,
      endPromptReminder: ({ context }) => context.config.endPromptReminderSeconds * 1000,
      endPromptInterrupt: ({ context }) => context.config.endPromptInterruptSeconds * 1000,
      judgeTimeout: ({ context }) => context.config.judgeTimeoutSeconds * 1000,
      callTimeout: ({ context }) => context.config.callTimeoutSeconds * 1000,
    },
    actions: {
      ensureModelsLoaded: () => {
        void Promise.resolve(deps.models.ensureLoaded()).catch(() => undefined);
      },
      setGoal: assign(({ event }) => {
        const { goal } = event as EventOf<"SET_GOAL">;
        return { goal, keyNames: [], setupProblem: null };
      }),
      prepareKeyNamesForGoal: ({ context }) => {
        if (context.goal.trim().length > 0) deps.keyNames.prepare(context.goal);
      },
      setKeyNames: assign(({ event }) => ({
        keyNames: [...(event as EventOf<"KEY_NAMES_PREPARED">).keyNames],
        setupProblem: null,
      })),
      clearKeyNames: assign({ keyNames: [], setupProblem: null }),
      setPlace: assign(({ context, event }) => {
        const { place } = event as EventOf<"SET_PLACE">;
        return {
          place,
          mode: place === "offline" ? null : (context.mode ?? context.settings.defaultMode),
          setupProblem: null,
        };
      }),
      setDuration: assign(({ event }) => ({
        durationMinutes: (event as EventOf<"SET_DURATION">).minutes,
        setupProblem: null,
      })),
      setMode: assign(({ event }) => ({
        mode: (event as EventOf<"SET_MODE">).mode,
        setupProblem: null,
      })),
      applySettingsInSetup: assign(({ context, event }) => {
        const { settings } = event as EventOf<"SETTINGS_CHANGED">;
        const durationMinutes =
          context.durationMinutes === context.settings.defaultDurationMinutes
            ? clampDuration(settings.defaultDurationMinutes, context.config)
            : context.durationMinutes;
        const mode =
          context.mode === context.settings.defaultMode ? settings.defaultMode : context.mode;
        return {
          settings,
          durationMinutes,
          mode: context.place === "offline" ? null : mode,
        };
      }),
      setSessionSlot: assign(({ event }) => ({
        anotherSessionActive: (event as EventOf<"SESSION_SLOT_CHANGED">).anotherSessionActive,
      })),
      markOffline: assign({ online: false }),
      markOnline: assign({ online: true }),
      clearSetupProblem: assign({ setupProblem: null, shareProblem: null }),
      refuseGoal: assign({ setupProblem: "goal" }),
      refusePlace: assign({ setupProblem: "place" }),
      refuseDuration: assign({ setupProblem: "duration" }),
      refuseMode: assign({ setupProblem: "mode" }),
      refuseStart: assign({ setupProblem: "incomplete" }),
      refuseRoutine: assign({ setupProblem: "routine" }),
      showOffline: assign({ setupProblem: "offline" }),
      showInProgress: assign({ setupProblem: "in-progress" }),
      prepareStart: assign(({ context }) => ({
        mode: context.place === "offline" ? null : context.mode,
        setupProblem: null,
      })),
      joinRoutine: assign(({ event }) => {
        const { occurrenceId, setup: routine } = event as EventOf<"JOIN_ROUTINE">;
        return {
          goal: routine.goal,
          keyNames: [...routine.keyNames],
          place: routine.place,
          mode: routine.place === "offline" ? null : routine.mode,
          durationMinutes: routine.durationMinutes,
          routineOccurrenceId: occurrenceId,
          setupProblem: null,
          shareProblem: null,
          shareLost: false,
          plan: null,
          planGiven: false,
          buddyReply: null,
          watch: createWatchProgress(routine.place === "on-screen" ? routine.mode : null),
        };
      }),
      recordPlan: assign(({ event }) => {
        const plan = (event as EventOf<"SUBMIT_PLAN">).plan.trim();
        return { plan, planGiven: true };
      }),
      skipPlan: assign({ plan: null, planGiven: false }),
      recordBuddyReply: assign(({ event }) => ({
        buddyReply: outputOf<string>(event),
      })),
      speakBuddyReply: ({ context, event }) => {
        if (context.settings.speaksAloud) deps.voice.speak(outputOf<string>(event));
      },
      prepareNudgeAudio: ({ context }) => {
        const lines = context.settings.conversation ? ALL_NUDGE_LINES : [...ALL_QUIET_NUDGE_LINES];
        void Promise.resolve(deps.voice.prepareNudgeLines(lines)).catch(() => undefined);
      },
      createSessionIdentity: enqueueActions(({ context, enqueue }) => {
        const startedAt = deps.now();
        const plannedMs = minutesToMs(context.durationMinutes);
        const mode = context.place === "on-screen" ? context.mode : null;
        enqueue.assign({
          sessionId: deps.newSessionId(),
          startedAt,
          plannedMs,
          remainingMs: plannedMs,
          activeSince: null,
          log: [{ kind: "start", at: startedAt }],
          watch: createWatchProgress(mode),
          shareLost: false,
          extensionsMinutes: [],
          endReason: null,
          technicalIssue: null,
          modelIssueReason: null,
          question: null,
          verdict: null,
          judgeSummary: null,
          completionSource: null,
          whatGotInTheWay: null,
          encouragement: null,
          congratulation: null,
          canExtend: false,
          extensionMaxMinutes: 0,
          extensionDefaultMinutes: 0,
          endPromptReminded: false,
          outcome: null,
          saveError: null,
          saveAttempts: 0,
          saveGaveUp: false,
        });
      }),
      clearSessionIdentity: assign({
        sessionId: null,
        startedAt: null,
        plannedMs: 0,
        remainingMs: 0,
        activeSince: null,
        log: [],
      }),
      // The claim timed out or failed, but its transaction may still land
      // (a lost commit response is retried inside the SDK). Tell the adapter
      // to release the record and slot if it does.
      abandonSessionClaim: ({ context }) => {
        if (context.sessionId !== null) deps.persistence.abandon(context.sessionId);
      },
      beginActivePhase: enqueueActions(({ context, enqueue }) => {
        const mode = context.place === "on-screen" ? context.mode : null;
        enqueue.assign({
          activeSince: deps.now(),
          endReason: null,
          question: null,
          endPromptReminded: false,
          shareLost: false,
          watch: resetStreak(context.watch, mode),
        });
      }),
      logContinue: enqueueActions(({ context, enqueue }) => {
        const at = deps.now();
        enqueue.assign({ log: [...context.log, { kind: "continue", at }] });
      }),
      extendSession: enqueueActions(({ context, event, enqueue }) => {
        const { minutes } = event as EventOf<"EXTEND">;
        const added = minutesToMs(minutes);
        enqueue.assign({
          plannedMs: context.plannedMs + added,
          remainingMs: context.remainingMs + added,
          activeSince: null,
          extensionsMinutes: [...context.extensionsMinutes, minutes],
          log: [...context.log, { kind: "extension", at: deps.now(), minutes }],
          question: null,
          endPromptReminded: false,
        });
      }),
      timeUp: enqueueActions(({ context, enqueue }) => {
        enqueue.assign({
          endReason: "time-up" as const,
          remainingMs: 0,
          activeSince: null,
          log: [...context.log, { kind: "end", at: deps.now(), reason: "time-up" as const }],
        });
      }),
      endEarly: enqueueActions(({ context, enqueue }) => {
        const endedAt = deps.now();
        const elapsed = context.activeSince === null ? 0 : endedAt - context.activeSince;
        enqueue.assign({
          endReason: "ended-early" as const,
          remainingMs: Math.max(0, context.remainingMs - elapsed),
          activeSince: null,
          log: [...context.log, { kind: "end", at: endedAt, reason: "ended-early" as const }],
        });
      }),
      shareStopped: enqueueActions(({ context, enqueue }) => {
        const endedAt = deps.now();
        const elapsed = context.activeSince === null ? 0 : endedAt - context.activeSince;
        enqueue.assign({
          endReason: "stopped-sharing" as const,
          remainingMs: Math.max(0, context.remainingMs - elapsed),
          activeSince: null,
          log: [...context.log, { kind: "end", at: endedAt, reason: "stopped-sharing" as const }],
        });
      }),
      // The watcher is an invoked callback actor (see the `screen` region), so
      // leaving the machine stops it and its cleanup calls unwatch. The
      // lifecycle only asks it to start or stop delivering.
      startWatching: raise({ type: "WATCH_START" }),
      stopWatching: raise({ type: "WATCH_STOP" }),
      // A late answer: the watcher captured the old names when it started, so
      // restart it on the same share with the machine's current context.
      restartWatcher: enqueueActions(({ enqueue }) => {
        enqueue.raise({ type: "WATCH_STOP" });
        enqueue.raise({ type: "WATCH_START" });
      }),
      pauseScreen: () => {
        deps.screen.pause();
      },
      resumeScreen: () => {
        deps.screen.resume();
      },
      pauseReading: assign(({ context }) => ({
        watch: { ...context.watch, offTaskSince: null, nudge: null },
      })),
      resumeReading: assign(({ context }) => {
        const mode = context.place === "on-screen" ? context.mode : null;
        return { watch: resetStreak(context.watch, mode) };
      }),
      modelLost: assign(({ event }) => ({
        modelIssueReason: (event as EventOf<"MODEL_LOST">).reason,
      })),
      noticeWrongSurface: assign({ shareProblem: "wrong-surface", setupProblem: null }),
      noticeShareCancelled: assign({ shareProblem: "cancelled", setupProblem: null }),
      stopShare: () => {
        deps.screen.stopShare();
      },
      markShareLost: assign({ shareLost: true }),
      updateAttention: assign(({ context, event }) => {
        const changed = event as EventOf<"ATTENTION_CHANGED">;
        return {
          attention: {
            tabVisible: changed.tabVisible ?? context.attention.tabVisible,
            pipOpen: changed.pipOpen ?? context.attention.pipOpen,
          },
        };
      }),
      openBuddyWindow: ({ self }) => {
        void deps.pip
          .open()
          .then((opened) => {
            // The tab can unmount while the window is opening; never send to
            // a stopped actor.
            if (opened && self.getSnapshot().status === "active") {
              self.send({ type: "ATTENTION_CHANGED", pipOpen: true });
            }
          })
          .catch(() => undefined);
      },
      maybeOpenBuddyWindow: ({ context, self }) => {
        if (!context.settings.autoOpenPip) return;
        void deps.pip
          .open()
          .then((opened) => {
            if (opened && self.getSnapshot().status === "active") {
              self.send({ type: "ATTENTION_CHANGED", pipOpen: true });
            }
          })
          .catch(() => undefined);
      },
      closeBuddyWindow: () => {
        deps.pip.close();
      },
      recordFinalFrame: enqueueActions(({ context, event: rawEvent, enqueue }) => {
        const event = rawEvent as EventOf<"FRAME_READ">;
        const update = applyFrame({
          watch: context.watch,
          log: context.log,
          verdict: event.verdict,
          note: event.note,
          now: deps.now(),
          mode: context.mode,
          config: context.config,
        });
        enqueue.assign({ watch: update.watch, log: update.log });
      }),
      handleFrame: enqueueActions(({ context, event: rawEvent, enqueue }) => {
        const event = rawEvent as EventOf<"FRAME_READ">;
        const update = applyFrame({
          watch: context.watch,
          log: context.log,
          verdict: event.verdict,
          note: event.note,
          now: deps.now(),
          mode: context.mode,
          config: context.config,
        });
        playNudgeEffects(context, update.effects, update.watch);
        enqueue.assign({ watch: update.watch, log: update.log });
      }),
      beginIdle: enqueueActions(({ context, enqueue }) => {
        const update = beginIdle({
          watch: context.watch,
          log: context.log,
          now: deps.now(),
          mode: context.mode,
        });
        playNudgeEffects(context, update.effects, update.watch);
        enqueue.assign({ watch: update.watch, log: update.log });
      }),
      repeatIdle: enqueueActions(({ context, enqueue }) => {
        const update = repeatIdle({
          watch: context.watch,
          log: context.log,
          now: deps.now(),
          mode: context.mode,
        });
        playNudgeEffects(context, update.effects, update.watch);
        enqueue.assign({ watch: update.watch, log: update.log });
      }),
      leaveIdleAndHandleFrame: enqueueActions(({ context, event: rawEvent, enqueue }) => {
        const event = rawEvent as EventOf<"FRAME_READ">;
        const ended = endIdle({
          watch: context.watch,
          log: context.log,
          now: deps.now(),
          mode: context.mode,
        });
        const update = applyFrame({
          watch: ended.watch,
          log: ended.log,
          verdict: event.verdict,
          note: event.note,
          now: deps.now(),
          mode: context.mode,
          config: context.config,
        });
        playNudgeEffects(context, update.effects, update.watch);
        enqueue.assign({ watch: update.watch, log: update.log });
      }),
      notifyTimeUpIfUnattended: ({ context }) => {
        if (
          context.endReason === "time-up" &&
          !context.attention.tabVisible &&
          !context.attention.pipOpen
        ) {
          deps.notifications.send({ kind: "time-up" });
        }
      },
      setJudgeVerdict: assign(({ event }) => {
        const { verdict, summary } = outputOf<JudgeResult>(event);
        return { verdict, judgeSummary: summary };
      }),
      judgeFailed: assign({ verdict: "unclear" as SessionVerdict, judgeSummary: null }),
      setBuddyDone: assign(({ event }) => {
        const { verdict, summary } = outputOf<JudgeResult>(event);
        return {
          verdict,
          judgeSummary: summary,
          outcome: "completed" as const,
          completionSource: "buddy" as const,
          activeSince: null,
        };
      }),
      askDidFinish: enqueueActions(({ context, enqueue }) => {
        const question: SessionQuestion = "did-finish";
        enqueue.assign(questionUpdate(question, context));
        if (context.settings.speaksAloud) deps.voice.speak(questionLine(question, context));
      }),
      askDidGetItWrong: enqueueActions(({ context, enqueue }) => {
        const question: SessionQuestion = "did-i-get-it-wrong";
        enqueue.assign(questionUpdate(question, context));
        if (context.settings.speaksAloud) deps.voice.speak(questionLine(question, context));
      }),
      askWhatGotInTheWay: enqueueActions(({ context, enqueue }) => {
        const question: SessionQuestion = "what-got-in-the-way";
        enqueue.assign(questionUpdate(question, context));
        if (context.settings.speaksAloud) deps.voice.speak(questionLine(question, context));
      }),
      askNextStep: enqueueActions(({ context, enqueue }) => {
        const question: SessionQuestion =
          context.endReason === "time-up" ? "extend-or-end" : "continue-or-end";
        enqueue.assign(questionUpdate(question, context));
        if (context.settings.speaksAloud) deps.voice.speak(questionLine(question, context));
      }),
      remindEndPrompt: enqueueActions(({ context, enqueue }) => {
        if (context.question !== null) {
          deps.notifications.send({ kind: "end-prompt-reminder", question: context.question });
        }
        enqueue.assign({ endPromptReminded: true });
      }),
      setWhatGotInTheWay: assign(({ event }) => ({
        whatGotInTheWay: (event as EventOf<"WHAT_GOT_IN_THE_WAY">).answer.trim(),
      })),
      recordEncouragement: assign(({ event }) => ({
        encouragement: outputOf<string>(event),
      })),
      recordCongratulation: assign(({ event }) => ({
        congratulation: outputOf<string>(event),
      })),
      speakEncouragement: ({ context }) => {
        if (context.settings.speaksAloud && context.encouragement !== null) {
          deps.voice.speak(context.encouragement);
        }
      },
      speakCongratulation: ({ context, event }) => {
        if (context.settings.speaksAloud) deps.voice.speak(outputOf<string>(event));
      },
      // A fallback also ends an abandoned reply: the chunks it had already
      // queued are cleared first, or they would play on top of this line.
      // (The reply's invoke signal is aborted after these actions, so the
      // adapter clears only what it owns: the generation and the caption.)
      fallbackCongratulation: enqueueActions(({ context, enqueue }) => {
        const line = FALLBACK_REPLIES.congratulation;
        enqueue.assign({ buddyReply: line, congratulation: line });
        if (context.settings.speaksAloud) {
          deps.voice.stop();
          deps.voice.speak(line);
        }
      }),
      fallbackPlanReply: enqueueActions(({ context, enqueue }) => {
        const line = FALLBACK_REPLIES.plan;
        enqueue.assign({ buddyReply: line });
        if (context.settings.speaksAloud) {
          deps.voice.stop();
          deps.voice.speak(line);
        }
      }),
      fallbackEncouragement: enqueueActions(({ context, enqueue }) => {
        const line = FALLBACK_REPLIES.encouragement;
        enqueue.assign({ encouragement: line });
        if (context.settings.speaksAloud) {
          deps.voice.stop();
          deps.voice.speak(line);
        }
      }),
      completeByUser: assign({
        outcome: "completed" as const,
        completionSource: "user" as const,
        activeSince: null,
      }),
      setNotCompleted: assign({
        outcome: "not-completed" as const,
        completionSource: null,
        activeSince: null,
      }),
      interruptSession: assign(({ context }) => {
        const at = deps.now();
        const elapsed = context.activeSince === null ? 0 : at - context.activeSince;
        return {
          outcome: "interrupted" as const,
          completionSource: null,
          remainingMs: Math.max(0, context.remainingMs - elapsed),
          activeSince: null,
        };
      }),
      // The cloud model's limit: Buddy says so at once, over anything queued.
      sayCloudLimit: ({ context }) => {
        if (!context.settings.speaksAloud) return;
        deps.voice.stop();
        deps.voice.speak(CLOUD_LIMIT_LINE);
      },
      technicalIssue: assign(({ context }) => {
        const at = deps.now();
        const elapsed = context.activeSince === null ? 0 : at - context.activeSince;
        return {
          outcome: "technical-issue" as const,
          completionSource: null,
          remainingMs: Math.max(0, context.remainingMs - elapsed),
          activeSince: null,
          technicalIssue: `${context.modelIssueReason ?? "on-device model unavailable"}, reload failed`,
        };
      }),
      cancelSession: assign({
        outcome: "cancelled" as const,
        completionSource: null,
        activeSince: null,
      }),
      heartbeat: () => {
        void Promise.resolve(deps.persistence.heartbeat()).catch(() => undefined);
      },
      saveFailed: enqueueActions(({ context, event, enqueue }) => {
        const error = errorOf(event);
        const saveAttempts = context.saveAttempts + 1;
        // A non-retryable error, or the attempt limit, means this tab can
        // never save. Stop the heartbeat so the stale rule can settle the
        // record as Interrupted and free the one-session slot (PRD 9.7).
        // The failure stays in context for the UI and any later retry.
        const gaveUp =
          !isRetryableSaveError(error) || saveAttempts >= context.config.saveMaxAttempts;
        enqueue.assign({
          saveAttempts,
          saveError: error instanceof Error ? error.message : "Could not save the session",
          saveGaveUp: context.saveGaveUp || gaveUp,
        });
        if (gaveUp && !context.saveGaveUp) {
          enqueue.raise({ type: "SAVE_GAVE_UP" });
        }
      }),
      saveTimedOut: assign({ saveError: "Saving the session took too long" }),
      clearSaveError: assign({ saveError: null }),
    },
  }).createMachine({
    id: "session",
    initial: "phases",
    context: ({ input }) => initialContext(input),
    states: {
      phases: {
        type: "parallel",
        on: {
          ATTENTION_CHANGED: { actions: "updateAttention" },
          // The slot can change during the intro too, so the real start
          // rechecks the latest value instead of the one read at START.
          SESSION_SLOT_CHANGED: { actions: "setSessionSlot" },
          OPEN_BUDDY_WINDOW: { actions: "openBuddyWindow" },
          HEARTBEAT_TIMEOUT: {
            guard: "sessionStarted",
            target: "#session.saving",
            actions: ["interruptSession", "stopWatching"],
          },
        },
        states: {
          lifecycle: {
            initial: "setup",
            on: {
              // The on-device answer can land after Start (the user may type
              // and press Start inside the debounce). Keep it when it belongs
              // to the current goal, so "Watching for" is never blank because
              // of a state change the user cannot see.
              KEY_NAMES_PREPARED: [{ guard: "keyNamesForCurrentGoal", actions: "setKeyNames" }],
            },
            states: {
              setup: {
                entry: "ensureModelsLoaded",
                initial: "form",
                on: {
                  SETTINGS_CHANGED: { actions: "applySettingsInSetup" },
                  SESSION_SLOT_CHANGED: { actions: "setSessionSlot" },
                },
                states: {
                  form: {
                    initial: "goal",
                    on: {
                      SET_GOAL: { actions: ["setGoal", "prepareKeyNamesForGoal"] },
                      KEY_NAMES_PREPARED: [
                        { guard: "keyNamesForCurrentGoal", actions: "setKeyNames" },
                      ],
                      SET_KEY_NAMES: { actions: "setKeyNames" },
                      CLEAR_KEY_NAMES: {
                        actions: ["clearKeyNames", "prepareKeyNamesForGoal"],
                      },
                      SET_PLACE: { actions: "setPlace" },
                      SET_DURATION: [
                        { guard: "eventDurationAllowed", actions: "setDuration" },
                        { actions: "refuseDuration" },
                      ],
                      SET_MODE: { actions: "setMode" },
                      NETWORK_OFFLINE: { target: "offline", actions: "markOffline" },
                      START: [
                        {
                          guard: "startBlockedOffline",
                          target: "offline",
                          actions: "markOffline",
                        },
                        { guard: "startBlockedBySession", target: "inProgress" },
                        { guard: "setupComplete", target: "#intro", actions: "prepareStart" },
                        { actions: "refuseStart" },
                      ],
                      JOIN_ROUTINE: [
                        {
                          guard: "startBlockedOffline",
                          target: "offline",
                          actions: "markOffline",
                        },
                        { guard: "startBlockedBySession", target: "inProgress" },
                        { guard: "routineSetupValid", target: "#intro", actions: "joinRoutine" },
                        { actions: "refuseRoutine" },
                      ],
                    },
                    states: {
                      hist: { type: "history" },
                      goal: {
                        on: {
                          NEXT: [
                            { guard: "goalValid", target: "place" },
                            { actions: "refuseGoal" },
                          ],
                        },
                      },
                      place: {
                        on: {
                          NEXT: [
                            { guard: "placeSelected", target: "duration" },
                            { actions: "refusePlace" },
                          ],
                        },
                      },
                      duration: {
                        on: {
                          NEXT: [
                            { guard: "durationAllowedAndOnScreen", target: "mode" },
                            { guard: "durationAllowed", actions: raise({ type: "START" }) },
                            { actions: "refuseDuration" },
                          ],
                        },
                      },
                      mode: {
                        on: {
                          NEXT: [
                            { guard: "modeSelected", actions: raise({ type: "START" }) },
                            { actions: "refuseMode" },
                          ],
                        },
                      },
                    },
                  },
                  offline: {
                    entry: "showOffline",
                    on: {
                      NETWORK_ONLINE: {
                        target: "form.hist",
                        actions: ["markOnline", "clearSetupProblem"],
                      },
                      START: { actions: "showOffline" },
                      JOIN_ROUTINE: { actions: "showOffline" },
                    },
                  },
                  inProgress: {
                    id: "inProgress",
                    // PRD 9.6: an on-screen start already holds a share
                    // while the claim runs. Every way into this state (the
                    // slot changed at the recheck, the claim was rejected or
                    // it timed out) must stop it, or Chrome keeps capturing
                    // with no session and the next Start asks for a second
                    // share. Without a share this is a no-op.
                    entry: ["showInProgress", "stopShare"],
                    on: {
                      SESSION_SLOT_CHANGED: [
                        {
                          guard: "noActiveSession",
                          target: "form.hist",
                          actions: ["setSessionSlot", "clearSetupProblem"],
                        },
                        { actions: "setSessionSlot" },
                      ],
                      START: { actions: "showInProgress" },
                      JOIN_ROUTINE: { actions: "showInProgress" },
                    },
                  },
                },
              },
              intro: {
                id: "intro",
                initial: "greeting",
                states: {
                  greeting: {
                    // Without a conversation Buddy asks for no plan: its
                    // hello ends with "start when you're ready", and the
                    // next screen (Share, or Start offline) is that click.
                    always: [{ guard: "noConversation", target: "done", actions: "skipPlan" }],
                    on: {
                      SUBMIT_PLAN: {
                        guard: "planNotBlank",
                        target: "reply",
                        actions: "recordPlan",
                      },
                      SKIP_PLAN: { target: "done", actions: "skipPlan" },
                      // PRD 9.4: the user can back out before the session
                      // starts; like End at the first Share screen, no record.
                      END: { target: "#session.finished", actions: "cancelSession" },
                    },
                  },
                  reply: {
                    // PRD 9.4: Buddy's reply may not be ready, but Skip and
                    // End stay accepted, and a slow or failed reply falls back
                    // to a fixed line so the session can start.
                    after: {
                      callTimeout: { target: "done", actions: "fallbackPlanReply" },
                    },
                    on: {
                      SKIP_PLAN: { target: "done" },
                      END: { target: "#session.finished", actions: "cancelSession" },
                    },
                    invoke: {
                      src: "buddyReply",
                      input: ({ context }) => ({
                        kind: "plan" as const,
                        goal: context.goal,
                        plan: context.plan ?? "",
                      }),
                      onDone: {
                        target: "done",
                        actions: ["recordBuddyReply", "speakBuddyReply"],
                      },
                      onError: { target: "done", actions: "fallbackPlanReply" },
                    },
                  },
                  // PRD 9.5 and the owner (round 5): an offline session shows
                  // an explicit Start button. The user might not be ready when
                  // Buddy finishes the intro, and the timer must not run until
                  // they click. On-screen continues straight to the share,
                  // which is itself the deliberate click.
                  ready: {
                    id: "introReady",
                    on: {
                      START: { target: "#starting" },
                      END: { target: "#session.finished", actions: "cancelSession" },
                    },
                  },
                  done: {
                    always: [
                      { guard: "onScreen", target: "#sharingStart" },
                      { target: "#introReady" },
                    ],
                  },
                },
              },
              sharingStart: {
                id: "sharingStart",
                initial: "prompt",
                entry: "prepareNudgeAudio",
                states: { prompt: {}, retry: {} },
                on: {
                  SHARE_STARTED: [
                    { guard: "wholeScreenShared", target: "#starting" },
                    { target: ".retry", actions: ["stopShare", "noticeWrongSurface"] },
                  ],
                  SHARE_CANCELLED: {
                    target: ".retry",
                    actions: ["stopShare", "noticeShareCancelled"],
                  },
                  // PRD 9.6: End beside the first Share screen backs out
                  // before a session record exists. Nothing is recorded.
                  END: { target: "#session.finished", actions: ["stopShare", "cancelSession"] },
                },
              },
              sharingContinue: {
                id: "sharingContinue",
                initial: "prompt",
                entry: ["stopShare", "prepareNudgeAudio"],
                states: { prompt: {}, retry: {} },
                on: {
                  SHARE_STARTED: [
                    { guard: "wholeScreenShared", target: "#watching" },
                    { target: ".retry", actions: ["stopShare", "noticeWrongSurface"] },
                  ],
                  SHARE_CANCELLED: {
                    target: ".retry",
                    actions: ["stopShare", "noticeShareCancelled"],
                  },
                  END: { target: "#session.saving", actions: "setNotCompleted" },
                },
              },
              starting: {
                id: "starting",
                // PRD 9.4/9.7: the timed session (record, clock and heartbeat)
                // starts here, not in setup or the intro. Decision 9: the slot
                // is checked again here, and the claim is awaited, so a lost
                // race never runs a session against a record it did not create.
                initial: "checking",
                states: {
                  checking: {
                    always: [
                      { guard: "startBlockedBySession", target: "#inProgress" },
                      { target: "claiming" },
                    ],
                  },
                  claiming: {
                    entry: "createSessionIdentity",
                    after: {
                      callTimeout: {
                        target: "#inProgress",
                        actions: ["abandonSessionClaim", "clearSessionIdentity"],
                      },
                    },
                    invoke: {
                      src: "startSession",
                      input: ({ context }) => toSessionStartRecord(context),
                      onDone: "claimed",
                      onError: {
                        target: "#inProgress",
                        actions: ["abandonSessionClaim", "clearSessionIdentity"],
                      },
                    },
                  },
                  claimed: {
                    // PRD 9.4/9.7: the heartbeat and the record only start
                    // after the slot transaction has won.
                    entry: [raise({ type: "HEARTBEAT_STARTED" }), "maybeOpenBuddyWindow"],
                    always: [
                      { guard: "onScreen", target: "#watching" },
                      { target: "#offlineSession" },
                    ],
                  },
                },
              },
              watching: {
                id: "watching",
                initial: "active",
                // unwatch is deliberately not an exit action: the end flow
                // waits for the last read, and only then stops delivery.
                entry: ["beginActivePhase", "startWatching"],
                after: {
                  untilTimeUp: { target: "#ending", actions: "timeUp" },
                },
                on: {
                  END: { target: "#ending", actions: ["endEarly", "stopShare"] },
                  SHARE_STOPPED: {
                    target: "#ending",
                    actions: ["shareStopped", "stopShare"],
                  },
                  MODEL_LOST: { target: ".issue", actions: "modelLost" },
                  // PRD 9.6: the cloud model refused a reading for its limit.
                  // Nothing here can be retried into working, so the share
                  // stops at once and the session is Interrupted: the neutral
                  // outcome, which never counts for or against the person.
                  CLOUD_LIMIT: {
                    target: "#session.saving",
                    actions: ["sayCloudLimit", "stopShare", "interruptSession", "stopWatching"],
                  },
                },
                states: {
                  active: {
                    after: {
                      idle: { target: "idle", actions: "beginIdle" },
                    },
                    on: {
                      FRAME_READ: [
                        {
                          guard: "frameChanged",
                          target: "active",
                          reenter: true,
                          actions: "handleFrame",
                        },
                        { actions: "handleFrame" },
                      ],
                      KEY_NAMES_PREPARED: [
                        {
                          guard: "keyNamesForCurrentGoal",
                          actions: ["setKeyNames", "restartWatcher"],
                        },
                      ],
                    },
                  },
                  idle: {
                    initial: "first",
                    states: {
                      first: {
                        after: {
                          idleRepeat: {
                            guard: "nudgesEnabled",
                            target: "again",
                            actions: "repeatIdle",
                          },
                        },
                      },
                      again: {
                        after: {
                          idleRepeat: {
                            guard: "nudgesEnabled",
                            target: "again",
                            reenter: true,
                            actions: "repeatIdle",
                          },
                        },
                      },
                    },
                    on: {
                      FRAME_READ: [
                        {
                          guard: "frameChanged",
                          target: "active",
                          actions: "leaveIdleAndHandleFrame",
                        },
                      ],
                      KEY_NAMES_PREPARED: [
                        {
                          guard: "keyNamesForCurrentGoal",
                          actions: ["setKeyNames", "restartWatcher"],
                        },
                      ],
                    },
                  },
                  issue: {
                    // PRD 9.6: if the reload fails the session ends here with
                    // a technical issue; it does not run the end flow. A hung
                    // reload counts as a failed one, and End still works.
                    entry: ["pauseScreen", "pauseReading"],
                    after: {
                      callTimeout: {
                        target: "#session.saving",
                        actions: ["technicalIssue", "stopWatching"],
                      },
                    },
                    invoke: {
                      src: "reloadModel",
                      onDone: [
                        {
                          guard: "modelReloaded",
                          target: "active",
                          actions: ["resumeScreen", "resumeReading"],
                        },
                        {
                          target: "#session.saving",
                          actions: ["technicalIssue", "stopWatching"],
                        },
                      ],
                      onError: {
                        target: "#session.saving",
                        actions: ["technicalIssue", "stopWatching"],
                      },
                    },
                    on: {
                      END: {
                        target: "#ending",
                        actions: ["endEarly", "stopWatching"],
                      },
                    },
                  },
                },
              },
              offlineSession: {
                id: "offlineSession",
                entry: "beginActivePhase",
                after: {
                  untilTimeUp: { target: "#ending", actions: "timeUp" },
                },
                on: {
                  END: { target: "#ending", actions: "endEarly" },
                },
              },
              ending: {
                id: "ending",
                initial: "settle",
                entry: "notifyTimeUpIfUnattended",
                on: {
                  // The share can be stopped while the user answers. Remember
                  // it so Extend/Continue asks for a new whole-screen share
                  // instead of resuming a share that is gone.
                  SHARE_STOPPED: {
                    actions: ["markShareLost", "stopShare"],
                  },
                },
                states: {
                  settle: {
                    // PRD 9.7: a screen read already running finishes first;
                    // its last frame joins the log before the judge runs. The
                    // timeout keeps a stuck read from holding the end flow.
                    after: {
                      callTimeout: { target: "route", actions: "stopWatching" },
                    },
                    invoke: {
                      src: "settleScreen",
                      onDone: { target: "route", actions: "stopWatching" },
                      onError: { target: "route", actions: "stopWatching" },
                    },
                    on: {
                      FRAME_READ: { actions: "recordFinalFrame" },
                      END: {
                        target: "#session.saving",
                        actions: ["setNotCompleted", "stopWatching"],
                      },
                    },
                  },
                  route: {
                    always: [
                      { guard: "offlinePlace", target: "awaiting", actions: "askDidFinish" },
                      { target: "judging" },
                    ],
                  },
                  judging: {
                    // PRD 9.7: a failed, invalid or timed-out judge call is
                    // unclear and asks the user, so a hung cloud call cannot
                    // hold the session (or the slot) forever.
                    after: {
                      judgeTimeout: {
                        target: "awaiting",
                        actions: ["judgeFailed", "askDidFinish"],
                      },
                    },
                    invoke: {
                      src: "judge",
                      input: ({ context }) => judgeInput(context),
                      onDone: [
                        {
                          guard: "judgeDone",
                          target: "congratulating",
                          actions: "setBuddyDone",
                        },
                        {
                          guard: "judgeUnclear",
                          target: "awaiting",
                          actions: ["setJudgeVerdict", "askDidFinish"],
                        },
                        {
                          target: "awaiting",
                          actions: ["setJudgeVerdict", "askDidGetItWrong"],
                        },
                      ],
                      onError: {
                        target: "awaiting",
                        actions: ["judgeFailed", "askDidFinish"],
                      },
                    },
                    on: {
                      END: {
                        target: "#session.saving",
                        actions: ["setNotCompleted", "stopWatching"],
                      },
                    },
                  },
                  awaiting: {
                    // PRD 9.7: the 5-minute reminder and the 1-minute
                    // interruption apply to every prompt; each new prompt
                    // re-enters this state and restarts them.
                    initial: "active",
                    states: {
                      active: {
                        after: {
                          endPromptReminder: {
                            target: "reminded",
                            actions: "remindEndPrompt",
                          },
                        },
                      },
                      reminded: {
                        after: {
                          endPromptInterrupt: {
                            target: "#session.saving",
                            actions: "interruptSession",
                          },
                        },
                      },
                    },
                    on: {
                      DID_FINISH: [
                        {
                          guard: "didFinishYes",
                          target: "congratulating",
                          actions: "completeByUser",
                        },
                        // No conversation: Buddy doesn't ask what got in the
                        // way. It encourages with a fixed line and goes
                        // straight to the next step's choices.
                        { guard: "didFinishNoQuiet", target: "encouraging" },
                        {
                          guard: "didFinishNo",
                          target: "awaiting",
                          reenter: true,
                          actions: "askWhatGotInTheWay",
                        },
                      ],
                      FINISHED_ANYWAY: [
                        {
                          guard: "finishedAnywayYes",
                          target: "congratulating",
                          actions: "completeByUser",
                        },
                        { guard: "finishedAnywayNoQuiet", target: "encouraging" },
                        {
                          guard: "finishedAnywayNo",
                          target: "awaiting",
                          reenter: true,
                          actions: "askWhatGotInTheWay",
                        },
                      ],
                      WHAT_GOT_IN_THE_WAY: [
                        {
                          guard: "whatGotInTheWayAnswer",
                          target: "encouraging",
                          actions: "setWhatGotInTheWay",
                        },
                      ],
                      // The answer is optional, like the plan (owner,
                      // 2026-11-30). Nothing was said, so there is nothing
                      // for Buddy to reply to: the fixed encouragement, then
                      // the next step's choices, with no model call.
                      SKIP_WHAT_GOT_IN_THE_WAY: [
                        {
                          guard: "whatGotInTheWayAsked",
                          target: "awaiting",
                          reenter: true,
                          actions: ["fallbackEncouragement", "askNextStep"],
                        },
                      ],
                      EXTEND: [
                        {
                          guard: "extensionOffered",
                          target: "resume",
                          actions: "extendSession",
                        },
                      ],
                      CONTINUE: [
                        {
                          guard: "continueOfferedOnScreen",
                          target: "#sharingContinue",
                          actions: "logContinue",
                        },
                        {
                          guard: "continueOfferedOffline",
                          target: "#offlineSession",
                          actions: "logContinue",
                        },
                      ],
                      // End is always available, even before the user has
                      // answered "Did you finish?" (PRD 9.7's ways out).
                      END: {
                        target: "#session.saving",
                        actions: "setNotCompleted",
                      },
                    },
                  },
                  encouraging: {
                    // PRD 9.7: encouragement leads to the next step, whose
                    // reminder/Interrupted timers must start even if the
                    // on-device reply fails or hangs.
                    after: {
                      callTimeout: {
                        target: "awaiting",
                        actions: ["fallbackEncouragement", "askNextStep"],
                      },
                    },
                    invoke: {
                      src: "buddyReply",
                      input: ({ context }) => ({
                        kind: "encouragement" as const,
                        goal: context.goal,
                        whatGotInTheWay: context.whatGotInTheWay ?? "",
                      }),
                      onDone: {
                        target: "awaiting",
                        actions: ["recordEncouragement", "speakEncouragement", "askNextStep"],
                      },
                      onError: {
                        target: "awaiting",
                        actions: ["fallbackEncouragement", "askNextStep"],
                      },
                    },
                    on: {
                      END: {
                        target: "#session.saving",
                        actions: "setNotCompleted",
                      },
                    },
                  },
                  congratulating: {
                    // PRD 9.7: the outcome is already known, so a failed,
                    // slow or hung reply must not stop the session from being
                    // saved. It falls back to a fixed line and saves anyway.
                    entry: "stopShare",
                    after: {
                      callTimeout: {
                        target: "#session.saving",
                        actions: "fallbackCongratulation",
                      },
                    },
                    invoke: {
                      src: "buddyReply",
                      input: ({ context }) => ({
                        kind: "congratulation" as const,
                        goal: context.goal,
                        plan: context.plan,
                        verdict: context.verdict,
                        summary: context.judgeSummary,
                      }),
                      onDone: {
                        target: "#session.saving",
                        actions: ["recordCongratulation", "speakCongratulation"],
                      },
                      onError: {
                        target: "#session.saving",
                        actions: "fallbackCongratulation",
                      },
                    },
                    on: {
                      // The outcome is already completed here; End only
                      // stops waiting for the reply.
                      END: { target: "#session.saving" },
                    },
                  },
                  resume: {
                    always: [
                      { guard: "onScreenWithLostShare", target: "#sharingContinue" },
                      { guard: "onScreen", target: "#watching" },
                      { target: "#offlineSession" },
                    ],
                  },
                },
              },
            },
          },
          heartbeat: {
            initial: "off",
            states: {
              off: {
                on: { HEARTBEAT_STARTED: "beating" },
              },
              beating: {
                after: {
                  heartbeat: {
                    target: "beating",
                    reenter: true,
                    actions: "heartbeat",
                  },
                },
              },
            },
          },
          screen: {
            // The watcher is an invoked callback so its cleanup unwatches.
            // It is idle for offline sessions.
            initial: "idle",
            states: {
              idle: {
                on: { WATCH_START: "active" },
              },
              active: {
                invoke: {
                  src: "watchScreen",
                  input: ({ context }) => ({ goal: context.goal, keyNames: context.keyNames }),
                },
                on: { WATCH_STOP: "idle" },
              },
            },
          },
        },
      },
      saving: {
        // PRD 9.7: the heartbeat keeps the record fresh until the save has
        // landed. A slow or offline save must not let another device mark
        // the session Interrupted first.
        type: "parallel",
        entry: "stopShare",
        states: {
          save: {
            initial: "attempt",
            states: {
              attempt: {
                // The save may be slow or offline; surface a retry after the
                // call timeout instead of waiting forever.
                after: {
                  callTimeout: { actions: "saveTimedOut" },
                },
                invoke: {
                  src: "saveSession",
                  input: ({ context }) => toSessionRecord(context),
                  onDone: { target: "#session.finished" },
                  onError: { actions: "saveFailed" },
                },
                on: {
                  NETWORK_ONLINE: {
                    guard: "saveFailed",
                    target: "attempt",
                    reenter: true,
                    actions: "clearSaveError",
                  },
                  RETRY_SAVE: {
                    target: "attempt",
                    reenter: true,
                    actions: "clearSaveError",
                  },
                },
              },
            },
          },
          heartbeat: {
            initial: "beating",
            states: {
              beating: {
                // The save gave up (a non-retryable error or the attempt
                // limit): stop refreshing the record, so the heartbeat
                // timeout frees the slot.
                on: { SAVE_GAVE_UP: "off" },
                after: {
                  heartbeat: {
                    target: "beating",
                    reenter: true,
                    actions: "heartbeat",
                  },
                },
              },
              off: { type: "final" },
            },
          },
        },
      },
      // A finished session has nothing left for Buddy's window to show or
      // do, so it closes with the session instead of sitting on "00:00 End".
      // The window manager owns the close (it unmounts the window's root and
      // closes it outside React's work), so this is safe even when End was
      // pressed inside that window.
      finished: { type: "final", entry: "closeBuddyWindow" },
    },
  });
}
