import { AlertDialog, Button, Spinner } from "@heroui/react";
import { useNavigate } from "@tanstack/react-router";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createActor } from "xstate";
import { env } from "~/config/runtime";
import { cloudAi } from "~/lib/cloud-ai";
import { type SpeechQuality, speechCheck } from "~/lib/device/speech";
import { isVoiceInputOff } from "~/lib/device/voice-input";
import { type ReaderRoute, readerRoute } from "~/lib/models/route";
import { appCloudKeyNames, appNano, appOcr, appVoiceModel } from "~/lib/models/shared";
import type { CaptionSnapshot } from "~/lib/session/captions";
import { createSessionDeps, type SessionEnvironment } from "~/lib/session/create-session-deps";
import { createFirestoreSessionStore } from "~/lib/session/firestore-sessions";
import { createSessionNotifications } from "~/lib/session/notifications";
import type { SpeechSession } from "~/lib/session/speech";
import { createSessionVoice } from "~/lib/session/voice";
import { createWorkerClock } from "~/lib/session/worker-clock";
import { useOnline } from "../../shared/hooks/useOnline";
import type { EarnedAward } from "../awards/AwardBadge";
import { type AwardEngine, createDefaultAwardEngine } from "../awards/engine";
import { rememberFreshAwards } from "../awards/fresh";
import type { SessionHandoff } from "../session-setup/handoff";
import { DEFAULT_SETTINGS, type Settings, VOICE_SPEED_RATE } from "../settings/settings";
import { appModelLoader, useModelStatus } from "../shell/model-status";
import { BuddyWindow, ISSUE_TEXT, type NUDGE_TEXT } from "./BuddyWindow";
import { CloudLimitDialog } from "./CloudLimitDialog";
import {
  buddyIntro,
  CANCELLED_LINE,
  continueShareLine,
  GETTING_READY_LINE,
  READY_FOR_START_LINE,
  READY_TO_SHARE_LINE,
  SHARE_CANCELLED_LINE,
  SHARE_LOADING_LINE,
  timeLeftWords,
  WRONG_SURFACE_LINE,
} from "./copy";
import { type EndPhase, EndScreen } from "./EndScreen";
import type { EndStep } from "./end";
import { DEFAULT_SESSION_SETTINGS, sessionConfigFromEnv } from "./machine/config";
import { createSessionMachine } from "./machine/machine";
import { nudgeLine, nudgeTurn } from "./machine/messages";
import type {
  NudgeKind,
  RoutineSessionSetup,
  SessionConfig,
  SessionContext,
  SessionEvent,
  SessionInput,
  SessionSettings,
} from "./machine/types";
import { useSessionMusic } from "./music/useSessionMusic";
import { EndAction, ShareActions, StartActions, WatchActions } from "./parts/Actions";
import { Composer } from "./parts/Composer";
import { ShareGuide } from "./parts/Extras";
import { WatchingFor } from "./parts/Resting";
import { SessionNotice } from "./SessionNotice";
import { SessionStage } from "./SessionStage";
import { SESSION_TIPS } from "./tips";
import type { BuddyLook, BuddyStatus, MusicState, SessionClock, SessionSetup, Turn } from "./types";
import { useLeaveGuard } from "./useLeaveGuard";

/** Where the machine is, flattened for the view (5a's states only). */
type Phase =
  | "form"
  | "offline"
  | "in-progress"
  | "intro"
  | "reply"
  | "ready"
  | "share"
  | "share-retry"
  | "share-continue"
  | "starting"
  | "watching"
  | "issue"
  | "offline-watching"
  | "ending"
  | "saving"
  | "finished"
  | "unknown";

interface SnapshotShape {
  context: SessionContext;
  matches(path: string): boolean;
}

/** How long Done waits for the awards check before going on without it. */
const DONE_WAITS_FOR_AWARDS_MS = 8000;

function phaseOf(snapshot: SnapshotShape): Phase {
  if (snapshot.matches("finished")) return "finished";
  if (snapshot.matches("saving")) return "saving";
  if (snapshot.matches("phases.lifecycle.setup.form")) return "form";
  if (snapshot.matches("phases.lifecycle.setup.offline")) return "offline";
  if (snapshot.matches("phases.lifecycle.setup.inProgress")) return "in-progress";
  if (snapshot.matches("phases.lifecycle.intro.greeting")) return "intro";
  if (snapshot.matches("phases.lifecycle.intro.reply")) return "reply";
  if (snapshot.matches("phases.lifecycle.intro.ready")) return "ready";
  if (snapshot.matches("phases.lifecycle.sharingStart.retry")) return "share-retry";
  if (snapshot.matches("phases.lifecycle.sharingStart")) return "share";
  if (snapshot.matches("phases.lifecycle.sharingContinue")) return "share-continue";
  if (snapshot.matches("phases.lifecycle.starting")) return "starting";
  if (snapshot.matches("phases.lifecycle.watching.issue")) return "issue";
  if (snapshot.matches("phases.lifecycle.watching")) return "watching";
  if (snapshot.matches("phases.lifecycle.offlineSession")) return "offline-watching";
  if (snapshot.matches("phases.lifecycle.ending")) return "ending";
  return "unknown";
}

/** Where the end flow is, for the one screen that shows it (PRD 9.7). */
function endPhaseOf(snapshot: SnapshotShape): EndPhase {
  if (snapshot.matches("phases.lifecycle.ending.settle")) return "settle";
  if (snapshot.matches("phases.lifecycle.ending.judging")) return "judging";
  if (snapshot.matches("phases.lifecycle.ending.awaiting")) return "awaiting";
  if (snapshot.matches("phases.lifecycle.ending.encouraging")) return "encouraging";
  if (snapshot.matches("phases.lifecycle.ending.congratulating")) return "congratulating";
  if (snapshot.matches("saving")) return "saving";
  return "finished";
}

/** True while the timed session runs and the clock must tick. */
function ticking(phase: Phase) {
  return phase === "watching" || phase === "issue" || phase === "offline-watching";
}

/**
 * Moves focus to the next thing that matters when a phase change takes the
 * focused control away (Skip, Send, Share, End). A notice's heading, the
 * stage's first control, or Buddy's words when every control is busy.
 */
function focusAfterPhase(phase: Phase) {
  const main = document.querySelector<HTMLElement>("#main");
  if (!main) return;
  if (musicStage(phase)) {
    const action = main.querySelector<HTMLElement>('[data-part="slot"] button:not([disabled])');
    if (action) {
      action.focus();
      return;
    }
    const said = main.querySelector<HTMLElement>('[data-part="say"]');
    if (said?.textContent?.trim()) {
      said.focus();
      return;
    }
  }
  main.querySelector<HTMLElement>("h1")?.focus();
}

/** True once this tab has claimed (or is claiming) a session record. */
function holdsRecord(phase: Phase) {
  return phase === "starting" || ticking(phase) || phase === "ending" || phase === "saving";
}

/** True while the session view (and with it the music control) is on screen. */
function musicStage(phase: Phase) {
  return (
    phase === "intro" ||
    phase === "reply" ||
    phase === "ready" ||
    phase === "share" ||
    phase === "share-retry" ||
    phase === "share-continue" ||
    phase === "starting" ||
    ticking(phase)
  );
}

function clockFor(snapshot: SnapshotShape, setup: SessionSetup, now: number): SessionClock {
  const phase = phaseOf(snapshot);
  const plannedMs = snapshot.context.plannedMs || setup.minutes * 60_000;
  const totalSeconds = plannedMs / 1000;
  if (ticking(phase)) {
    const elapsed =
      snapshot.context.activeSince === null ? 0 : Math.max(0, now - snapshot.context.activeSince);
    return {
      totalSeconds,
      leftSeconds: Math.max(0, (snapshot.context.remainingMs - elapsed) / 1000),
      state: "running",
    };
  }
  // Continue resumes the time that was left, so the re-share step shows it
  // rather than the full duration the clock would show for a fresh start.
  if (phase === "share-continue") {
    return {
      totalSeconds,
      leftSeconds: Math.max(0, snapshot.context.remainingMs / 1000),
      state: "ready",
    };
  }
  if (phase === "ending" || phase === "saving" || phase === "finished") {
    return {
      totalSeconds,
      leftSeconds: Math.max(0, snapshot.context.remainingMs / 1000),
      state: "stopped",
    };
  }
  return { totalSeconds, leftSeconds: totalSeconds, state: "ready" };
}

function statusFor(snapshot: SnapshotShape): BuddyStatus {
  const phase = phaseOf(snapshot);
  if (phase === "issue") return "issue";
  if (phase !== "watching") return "none";
  return snapshot.context.watch.emoji ?? "calm";
}

function placeLine(setup: SessionSetup): "on-screen" | "offline" {
  return setup.where === "device" ? "on-screen" : "offline";
}

function toRoutineSetup(setup: SessionSetup): RoutineSessionSetup {
  return {
    goal: setup.goal,
    place: placeLine(setup),
    mode: setup.where === "device" ? (setup.mode ?? "relaxed") : null,
    durationMinutes: setup.minutes,
    keyNames: [...setup.keyNames],
  };
}

/** One second, only while the clock runs, so the countdown is live. */
function useNow(active: boolean, now: () => number) {
  const [value, setValue] = useState(now);
  useEffect(() => {
    if (!active) return;
    setValue(now());
    const timer = setInterval(() => setValue(now()), 1000);
    return () => clearInterval(timer);
  }, [active, now]);
  return value;
}

/** Buddy's streamed words, revealed with the voice (PRD 9.9). */
function useCaptions(environment: SessionEnvironment): CaptionSnapshot {
  const { subscribe, getSnapshot } = environment.captions;
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/**
 * The voice turn: Chrome's recognition starts, the view shows Listening,
 * and Stop sends the one final transcript. Cancel throws it away. The words
 * heard are never shown (owner, round 5).
 */
function useVoiceTurn(
  speech: SpeechSession,
  limitSeconds: number,
  onResult: (text: string) => void,
) {
  const [listening, setListening] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | undefined>();
  const startedAt = useRef(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const clearTimer = useCallback(() => {
    if (timer.current !== null) clearInterval(timer.current);
    timer.current = null;
  }, []);
  const start = () => {
    startedAt.current = Date.now();
    setSecondsLeft(limitSeconds);
    setListening(true);
    speech.start({
      // Chrome can stop on its own at the speaking limit, with no result.
      // That arrives as onListening(false) alone, so the countdown must end
      // here too.
      onListening: (listening) => {
        setListening(listening);
        if (!listening) clearTimer();
      },
      onLevel: () => undefined,
      onResult: (text) => {
        clearTimer();
        setListening(false);
        onResult(text);
      },
      onError: () => {
        clearTimer();
        setListening(false);
      },
    });
    clearTimer();
    timer.current = setInterval(() => {
      const left = limitSeconds - Math.floor((Date.now() - startedAt.current) / 1000);
      setSecondsLeft(Math.max(0, left));
    }, 250);
  };
  const stop = () => {
    clearTimer();
    speech.stop();
  };
  const cancel = () => {
    clearTimer();
    speech.cancel();
    setListening(false);
  };
  useEffect(
    () => () => {
      clearTimer();
      speech.cancel();
    },
    [clearTimer, speech],
  );
  return { listening, secondsLeft, start, stop, cancel };
}

/** Adapter events are held until the actor is running. */
interface EventQueue {
  sink(event: SessionEvent): void;
  connect(send: (event: SessionEvent) => void): void;
  flush(): void;
}

function createEventQueue(): EventQueue {
  const pending: SessionEvent[] = [];
  let send: ((event: SessionEvent) => void) | null = null;
  return {
    sink(event) {
      if (send) send(event);
      else pending.push(event);
    },
    connect(next) {
      send = next;
    },
    flush() {
      for (const event of pending.splice(0)) send?.(event);
    },
  };
}

export type SessionEnvironmentFactory = (sink: (event: SessionEvent) => void) => SessionEnvironment;

export interface SessionScreenProps {
  handoff: SessionHandoff | null;
  /** Buddy's avatar; Eri when omitted. */
  buddy?: BuddyLook;
  /** Test seam: every adapter and side effect, already built. */
  createEnvironment?: SessionEnvironmentFactory;
  /** Test seam: the machine's developer config. */
  config?: SessionConfig;
  /** Test seam: the user's settings snapshot. */
  settings?: SessionSettings;
  /** Test seam: which reader the device uses; the app reads `readerRoute()`. */
  reader?: ReaderRoute;
  /**
   * The account's settings (PRD 9.15). They are read once, when the session
   * starts, and stay fixed for it: a change made during the session applies
   * from the next one (PRD 9.4).
   */
  account?: Settings;
  /** Test seam: the clock XState's delays run on; the Worker clock by default. */
  createClock?: () => ReturnType<typeof createWorkerClock>;
  /** Test seam: another session already holds the slot. */
  anotherSessionActive?: boolean;
  modelLoading?: boolean;
  notifyOff?: boolean;
  /** Test seam: force the mic off or on instead of reading the device flag. */
  voiceAvailable?: boolean;
  /** The account is a guest: after the end message, remind them to sign in. */
  guest?: boolean;
  /** Test seam: the awards engine; #16 replaces its default. */
  awards?: AwardEngine;
}

interface ScreenRun {
  environment: SessionEnvironment;
  events: EventQueue;
  config: SessionConfig;
  settings: SessionSettings;
  /** Gemini Nano on the device, or the text reader and the cloud without it. */
  reader: ReaderRoute;
  input: SessionInput;
  /** The account's settings as they were when the session started. */
  account: Settings;
  awardEngine: AwardEngine;
  /** An injected environment: its speech adapter already knows its pack. */
  external: boolean;
  quality: { current: SpeechQuality | undefined };
  voiceInputOff: boolean;
  notifyOff: boolean;
}

function buildRun(props: SessionScreenProps, handoff: SessionHandoff): ScreenRun {
  const setup = handoff.setup;
  const config = props.config ?? sessionConfigFromEnv(env);
  // A snapshot: the settings in force at the start stay fixed (PRD 9.4).
  const account: Settings = { ...(props.account ?? DEFAULT_SETTINGS) };
  // The mic needs both: the user wants voice input, and Chrome's speech pack
  // can run in this browser (PRD 9.8).
  const voiceInputOff =
    props.voiceAvailable === false
      ? true
      : props.voiceAvailable === true
        ? false
        : account.voiceInput === "off" || isVoiceInputOff();
  const quality: { current: SpeechQuality | undefined } = { current: undefined };
  // Which reader this device uses is fixed for the session, like the
  // settings. Without Gemini Nano there is no conversation with Buddy.
  const reader: ReaderRoute = props.reader ?? readerRoute();
  const settings: SessionSettings = {
    ...DEFAULT_SESSION_SETTINGS,
    defaultExtensionMinutes: account.extensionMinutes,
    autoOpenPip: account.autoPip,
    speaksAloud: account.speaksAloud,
    buddyVoice: account.voice,
    musicTrack: account.musicTrack,
    conversation: reader === "device",
    ...props.settings,
    defaultDurationMinutes: setup.minutes,
    defaultMode: setup.mode ?? "relaxed",
    voiceInputAvailable: !voiceInputOff,
  };
  const events = createEventQueue();
  let environment: SessionEnvironment;
  if (props.createEnvironment) {
    environment = props.createEnvironment(events.sink);
  } else {
    environment = createSessionDeps({
      config,
      persistence: {
        store: createFirestoreSessionStore(),
        heartbeatTimeoutMs: env.VITE_HEARTBEAT_TIMEOUT_SECONDS * 1000,
      },
      // The app's one Nano client and one voice model (TECH-STACK 7.1): the
      // model loader has usually loaded both already (PRD 9.10). A device
      // without Nano gets the on-device text reader and the cloud instead
      // (TECH-STACK 7.4), and never creates a Nano client.
      ...(reader === "cloud"
        ? {
            reader,
            ocr: appOcr(),
            cloud: cloudAi,
            cloudKeyNames: appCloudKeyNames(),
            cloudReads: {
              minIntervalMs: env.VITE_CLOUD_READ_MIN_SECONDS * 1000,
              sameScreenMs: env.VITE_STILL_FRAME_INTERVAL_SECONDS * 1000,
              backoffMs: env.VITE_STILL_FRAME_INTERVAL_SECONDS * 1000,
              maxCallsPerSession: env.VITE_CLOUD_READS_PER_SESSION,
            },
          }
        : { nano: appNano() }),
      voice: createSessionVoice({
        load: () => appVoiceModel().load(),
        sharedModel: true,
        voice: () => (account.voice === DEFAULT_SETTINGS.voice ? undefined : account.voice),
        rate: () => VOICE_SPEED_RATE[account.voiceSpeed],
      }),
      notifications: createSessionNotifications({ silent: !account.notificationSound }),
      speechQuality: () => quality.current,
      spokenReplyLimitSeconds: config.spokenReplyLimitSeconds,
      speaksAloud: () => settings.speaksAloud,
      onEvent: events.sink,
    });
  }
  return {
    environment,
    events,
    config,
    settings,
    reader,
    account,
    input: {
      config,
      settings,
      online: typeof navigator === "undefined" ? true : navigator.onLine,
      anotherSessionActive: props.anotherSessionActive ?? false,
      attention: {
        tabVisible: typeof document === "undefined" ? true : document.visibilityState !== "hidden",
        pipOpen: false,
      },
    },
    awardEngine: props.awards ?? createDefaultAwardEngine(),
    external: props.createEnvironment !== undefined,
    quality,
    voiceInputOff,
    notifyOff: props.notifyOff ?? environment.notifications.permission() !== "granted",
  };
}

/**
 * The session route's screen (PRD 8.1, 9.4-9.7): it owns one machine run
 * for one hand-off from setup or a routine. Every side effect is injected,
 * so the whole flow runs without a screen, a model or Firestore in tests.
 */
export function SessionScreen(props: SessionScreenProps) {
  if (!props.handoff) return <NoSession />;
  return <SessionRunner {...props} handoff={props.handoff} />;
}

function SessionRunner({
  handoff,
  buddy,
  createEnvironment,
  config,
  settings,
  account,
  createClock,
  anotherSessionActive,
  modelLoading: forceLoading,
  notifyOff,
  voiceAvailable,
  guest = false,
  awards: awardsProp,
}: SessionScreenProps & { handoff: SessionHandoff }) {
  const navigate = useNavigate();
  const setup = handoff.setup;
  const title = handoff.kind === "routine" ? handoff.name : undefined;
  const [run] = useState(() =>
    buildRun(
      {
        handoff,
        buddy,
        createEnvironment,
        config,
        settings,
        account,
        anotherSessionActive,
        modelLoading: forceLoading,
        notifyOff,
        voiceAvailable,
        guest,
        awards: awardsProp,
      },
      handoff,
    ),
  );
  // Every XState delay (time up, idle, heartbeat, end prompts, timeouts) runs
  // on the Worker clock, so Chrome's hidden-tab throttling cannot stretch it
  // (TECH-STACK 5.1, 7.3). The clock falls back to page timers where Workers
  // are unavailable.
  const [sessionClock] = useState(() => (createClock ?? createWorkerClock)());
  const [actor] = useState(() =>
    createActor(createSessionMachine(run.environment), {
      clock: sessionClock,
      input: run.input,
    }),
  );
  const snapshot = useSyncExternalStore(
    (onChange) => {
      const subscription = actor.subscribe(onChange);
      return () => subscription.unsubscribe();
    },
    () => actor.getSnapshot(),
    () => actor.getSnapshot(),
  ) as SnapshotShape;
  const phase = phaseOf(snapshot);
  const endPhase = endPhaseOf(snapshot);
  const context = snapshot.context;
  const now = useNow(ticking(phase), run.environment.now);
  const clock = clockFor(snapshot, setup, now);
  const status = statusFor(snapshot);
  const captions = useCaptions(run.environment);
  const online = useOnline();
  const model = useModelStatus();
  const modelLoading = forceLoading ?? model === "loading";
  // The music control starts from the account's defaults and then works
  // live, for this session only (PRD 9.4, 9.17).
  const [music, setMusic] = useState<MusicState>({
    on: run.account.music,
    volume: run.account.musicVolume,
  });
  useSessionMusic(music, run.settings.musicTrack, musicStage(phase));
  const [started, setStarted] = useState(false);
  const [voiceReady, setVoiceReady] = useState(run.external ? !run.voiceInputOff : false);
  const [endStep, setEndStep] = useState<EndStep>("message");
  const [earned, setEarned] = useState<readonly EarnedAward[] | null>(null);
  const evaluated = useRef<string | null>(null);
  // A record exists from the claim until the save settles. The blocked
  // navigation waits for the end to be recorded before it goes through.
  const recordActive =
    holdsRecord(phase) && !(phase === "saving" && snapshot.context.saveError !== null);
  // END is already on its way once the session is ending or saving (End, time
  // up, sharing stopped), so a Back press there has nothing left to ask; it
  // only waits for the save.
  const endingByItself = phase === "ending" || phase === "saving";
  const blocker = useLeaveGuard(recordActive);
  const [leaveConfirmed, setLeaveConfirmed] = useState(false);
  const leaveResolved = useRef(false);
  const blockerWasBlocked = useRef(false);

  // The real speech pack's quality is probed once; the mic appears only
  // when Chrome can recognise speech on this computer.
  useEffect(() => {
    if (run.external || run.voiceInputOff) return;
    let active = true;
    void speechCheck().then((result) => {
      if (!active) return;
      run.quality.current = result.quality;
      setVoiceReady(result.status === "ready");
    });
    return () => {
      active = false;
    };
  }, [run]);

  // React runs effects twice in development (setup, cleanup, setup). The
  // actor and its adapters must survive that: treat a cleanup that is
  // followed by a setup in the same tick as the same mount, and only dispose
  // when no setup comes back. The timer is the one commit boundary.
  const began = useRef(false);
  const releaseModels = useRef<(() => void) | null>(null);
  const disposeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useLayoutEffect(() => {
    if (disposeTimer.current !== null) {
      clearTimeout(disposeTimer.current);
      disposeTimer.current = null;
    }
    if (!began.current) {
      began.current = true;
      const send = (event: SessionEvent) => actor.send(event);
      run.events.connect(send);
      // The session uses the models from here to its end, so they are loaded
      // now (a routine join has no setup step to do it) and never unloaded
      // while Buddy is watching (PRD 9.10).
      releaseModels.current = appModelLoader().hold();
      void appModelLoader().ensure();
      actor.start();
      run.events.flush();
      if (handoff.kind === "routine") {
        send({
          type: "JOIN_ROUTINE",
          occurrenceId: handoff.occurrenceId,
          setup: toRoutineSetup(setup),
        });
      } else {
        send({ type: "SET_GOAL", goal: setup.goal });
        if (setup.keyNames.length > 0) {
          send({ type: "SET_KEY_NAMES", keyNames: [...setup.keyNames] });
        }
        send({ type: "SET_PLACE", place: placeLine(setup) });
        send({ type: "SET_DURATION", minutes: setup.minutes });
        if (setup.where === "device") send({ type: "SET_MODE", mode: setup.mode ?? "relaxed" });
        send({ type: "START" });
      }
      setStarted(true);
    }
    return () => {
      disposeTimer.current = setTimeout(() => {
        disposeTimer.current = null;
        actor.stop();
        sessionClock.dispose();
        run.environment.dispose();
        releaseModels.current?.();
        releaseModels.current = null;
      }, 0);
    };
  }, [actor, handoff, run.environment, run.events, sessionClock, setup]);

  useEffect(() => {
    if (!started) return;
    document.querySelector<HTMLElement>("#main h1")?.focus();
  }, [started]);

  // A phase change removes the control that had focus. Move it to the next
  // meaningful element instead of letting it fall to <body>.
  const lastPhase = useRef<Phase | null>(null);
  useEffect(() => {
    if (!started) return;
    const previous = lastPhase.current;
    lastPhase.current = phase;
    // The dialog owns focus while it is open; Keep going focuses after it.
    if (blocker.status === "blocked") return;
    if (previous === null || previous === phase) return;
    focusAfterPhase(phase);
  }, [blocker.status, phase, started]);

  useEffect(() => {
    if (!started || actor.getSnapshot().status !== "active") return;
    actor.send({ type: online ? "NETWORK_ONLINE" : "NETWORK_OFFLINE" });
  }, [actor, online, started]);

  useEffect(() => {
    const onChange = () => {
      if (actor.getSnapshot().status !== "active") return;
      actor.send({
        type: "ATTENTION_CHANGED",
        tabVisible: document.visibilityState !== "hidden",
      });
    };
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, [actor]);

  // PRD 9.7: awards earned during the session are celebrated after Buddy's
  // end message. The progress engine is asked only once the record is
  // saved. For an outcome that can earn an award it logs the session and
  // writes what it earned in the same call; for the neutral outcomes it only
  // logs the session.
  useEffect(() => {
    if (phase !== "finished" || !context.sessionId) return;
    if (context.outcome === null || context.outcome === "cancelled") return;
    if (evaluated.current === context.sessionId) return;
    evaluated.current = context.sessionId;
    if (context.outcome !== "completed" && context.outcome !== "not-completed") {
      // Interrupted and technical-issue sessions earn nothing, but they
      // still belong in the activity log (PRD 9.12).
      run.awardEngine.log(context.sessionId).catch((error: unknown) => {
        console.error("Dakoro couldn't log the session.", error);
      });
      return;
    }
    run.awardEngine.session(context.sessionId).then(
      (list) => setEarned(list),
      (error: unknown) => {
        console.error("Dakoro couldn't check the session's awards.", error);
        setEarned([]);
      },
    );
  }, [phase, context.sessionId, context.outcome, run.awardEngine]);

  // Once the awards moment is on screen the celebration is the user's
  // sighting of them: mark them seen so the dashboard does not celebrate
  // the same awards again (the card, carousel and a second confetti burst).
  // Achievements' "New" chips come from the ids just celebrated, not from
  // `seenAt`: they are kept for this tab (`awards/fresh.ts`), so nothing is
  // lost for that page.
  // Done is offered as soon as Buddy's last line is up and stays put from
  // then on: it is never swapped for a progress line and back while the
  // record saves and the awards are checked (review: it appeared, vanished
  // for 9 seconds and came back). It can therefore be pressed before the
  // awards check has answered. Pressed then, it waits for the answer,
  // showing "Checking for new awards", for a few seconds at most, so a slow
  // or offline save never traps the user: awards it missed stay unseen for
  // the dashboard.
  const [doneWaiting, setDoneWaiting] = useState(false);
  const canEarn = context.outcome === "completed" || context.outcome === "not-completed";
  const saveFailed = context.saveError !== null;
  useEffect(() => {
    if (!doneWaiting) return;
    // The save failed after Done was pressed: the screen now offers a retry,
    // and must not walk away from it by itself.
    if (saveFailed) {
      setDoneWaiting(false);
      return;
    }
    const proceed = () => {
      setDoneWaiting(false);
      if (earned !== null && earned.length > 0) setEndStep("awards");
      else if (guest) setEndStep("guest");
      else void navigate({ to: "/app/dashboard" });
    };
    if (earned !== null) {
      proceed();
      return;
    }
    const timer = setTimeout(proceed, DONE_WAITS_FOR_AWARDS_MS);
    return () => clearTimeout(timer);
  }, [doneWaiting, earned, guest, navigate, saveFailed]);

  const awardsSeen = useRef(false);
  useEffect(() => {
    if (endStep !== "awards" || earned === null || earned.length === 0) return;
    if (awardsSeen.current) return;
    awardsSeen.current = true;
    // Achievements points these out as "New" the next time it is opened.
    rememberFreshAwards(earned.map((award) => award.id));
    run.awardEngine.markSeen(earned.map((award) => award.id)).catch((error: unknown) => {
      console.error("Dakoro couldn't mark the awards as celebrated.", error);
    });
  }, [endStep, earned, run.awardEngine]);

  const voice = useVoiceTurn(run.environment.speech, run.config.spokenReplyLimitSeconds, (text) => {
    const current = actor.getSnapshot().context;
    if (current.question === "what-got-in-the-way") {
      actor.send({ type: "WHAT_GOT_IN_THE_WAY", answer: text });
    } else {
      actor.send({ type: "SUBMIT_PLAN", plan: text });
    }
  });

  // The user confirmed leaving. A claim in flight has no End handler yet, so
  // end as soon as the timed states are reached; ending and saving already
  // send their own END.
  useEffect(() => {
    if (!leaveConfirmed) return;
    if (phase === "watching" || phase === "issue" || phase === "offline-watching") {
      actor.send({ type: "END" });
    }
  }, [actor, leaveConfirmed, phase]);

  // A Back press on the ended page is a leave too, but there is no question
  // to ask: END was already sent. Treat it as confirmed and let the save
  // settle, without the dialog.
  useEffect(() => {
    if (blocker.status !== "blocked" || !endingByItself) return;
    setLeaveConfirmed(true);
  }, [blocker.status, endingByItself]);

  // Let the blocked navigation through only once the record has settled. A
  // failed save is left to the stale rule instead of trapping the user here.
  useEffect(() => {
    if (!leaveConfirmed || leaveResolved.current) return;
    if (blocker.status !== "blocked" || recordActive) return;
    leaveResolved.current = true;
    blocker.proceed();
  }, [blocker, leaveConfirmed, recordActive]);

  // Keep going closes the dialog. The trigger is hidden, so put focus back
  // on the session's next control rather than letting the browser drop it.
  useEffect(() => {
    if (blocker.status === "blocked") {
      blockerWasBlocked.current = true;
      return;
    }
    if (!blockerWasBlocked.current) return;
    blockerWasBlocked.current = false;
    if (!leaveConfirmed) focusAfterPhase(phase);
  }, [blocker.status, leaveConfirmed, phase]);

  // Why Buddy stopped, when the cloud model's limit was the reason. The
  // explanation waits for the session to be closed (or for the judge's
  // question to be up), so it is never shown over a screen still changing.
  const limits = run.environment.cloudLimit;
  const cloudLimit = useSyncExternalStore(limits.subscribe, limits.get, () => null);
  const [limitRead, setLimitRead] = useState(false);
  const limitShown =
    cloudLimit !== null &&
    !limitRead &&
    (cloudLimit === "judge" ? phase === "ending" : phase === "finished" || phase === "saving");

  const send = (event: SessionEvent) => {
    // End and Skip stop the reply and the voice at the click, not when the
    // screen finally unmounts (PRD 9.9).
    if (
      event.type === "END" ||
      event.type === "SKIP_PLAN" ||
      event.type === "SKIP_WHAT_GOT_IN_THE_WAY"
    ) {
      run.environment.buddy.cancel();
      run.environment.voice.stop();
    }
    actor.send(event);
  };
  const leaveDialog = (
    <>
      <LeaveSessionDialog
        open={blocker.status === "blocked" && !leaveConfirmed && !endingByItself}
        onEnd={() => {
          setLeaveConfirmed(true);
          send({ type: "END" });
        }}
        onKeepGoing={() => blocker.status === "blocked" && blocker.reset()}
      />
      {/* PRD 9.6, 9.7: the cloud model's limit stopped the watching, or the
          judge. The session's own screen stays behind it: closed as
          Interrupted, or asking "Did you finish?". */}
      <CloudLimitDialog
        kind={limitShown ? cloudLimit : null}
        onClose={() => setLimitRead(true)}
        onPrimary={() => {
          setLimitRead(true);
          if (cloudLimit === "watching") void navigate({ to: "/app/dashboard" });
        }}
        withoutNano={run.reader === "cloud"}
      />
    </>
  );
  const goal = context.goal || setup.goal;
  const keyNames = context.keyNames.length > 0 ? context.keyNames : setup.keyNames;
  const nudge = phase === "watching" || phase === "issue" ? context.watch.nudge : null;
  // A question where Buddy converses; a statement on a device without Nano.
  const nudgeWords = nudge
    ? nudgeLine(nudge, run.settings.conversation, nudgeTurn(context.watch))
    : undefined;
  const introTurn: Turn = {
    id: "hello",
    who: "buddy",
    text: buddyIntro(
      setup,
      voiceReady,
      run.notifyOff,
      run.config.focusedOffTaskSeconds,
      run.reader,
    ),
  };
  // "Show Buddy's words while it speaks" (PRD 9.9): with it off, the words
  // wait until Buddy has said them. With speech off they are the only way to
  // follow Buddy, so they always stream.
  const showWords = run.account.captions || !run.settings.speaksAloud;
  // A reply is live from the moment it starts, but with speech on its words
  // are held until the voice starts them, which can take many seconds on a
  // cold voice model. Until there is a word to show there is no caption, so
  // the views keep Buddy's thinking state instead of an empty bubble.
  const liveReply =
    captions.live && showWords && captions.text.trim().length > 0 ? captions.text : null;
  // Buddy's reply has started but none of it can be shown yet.
  const replyWaiting = captions.live && liveReply === null;
  const replyText = liveReply ?? context.buddyReply;
  const replyTurn: Turn | null = replyText ? { id: "reply", who: "buddy", text: replyText } : null;
  const shareProblemLine =
    context.shareProblem === "wrong-surface"
      ? WRONG_SURFACE_LINE
      : context.shareProblem === "cancelled"
        ? SHARE_CANCELLED_LINE
        : null;
  const turns: Turn[] = [];
  const inIntroOrShare =
    phase === "intro" ||
    phase === "reply" ||
    phase === "ready" ||
    phase === "share" ||
    phase === "share-retry" ||
    phase === "share-continue" ||
    phase === "starting";
  if (phase === "intro" && modelLoading) {
    // The loading state replaces the conversation until Buddy can answer.
  } else if (phase === "share-continue") {
    // Continue asks for the screen again; it is not a second intro, and
    // Buddy says how much time is being picked back up (PRD 9.7).
    turns.push({
      id: "share-continue",
      who: "buddy",
      text: continueShareLine(timeLeftWords(context.remainingMs)),
    });
  } else if (inIntroOrShare) {
    turns.push(introTurn);
    if (replyTurn) turns.push(replyTurn);
    // Without Gemini Nano there is no plan turn: Buddy's hello is the whole
    // intro and already ends with "whenever you're ready" (PRD 9.4), so it
    // stays up beside Share or Start instead of being replaced.
    const helloStands = run.reader === "cloud";
    if (phase === "ready" && !replyTurn && !helloStands) {
      turns.push({ id: "ready", who: "buddy", text: READY_FOR_START_LINE });
    }
    if (phase === "share" && !replyTurn && !modelLoading && !helloStands) {
      // The plan was skipped: the intro's "What's your plan?" must not stay
      // beside the Share screen button.
      turns.push({ id: "share", who: "buddy", text: READY_TO_SHARE_LINE });
    }
    if (phase === "share" && modelLoading) {
      turns.push({ id: "share-loading", who: "buddy", text: SHARE_LOADING_LINE });
    }
    if (phase === "share-retry" && shareProblemLine) {
      turns.push({
        id: "share-problem",
        who: "buddy",
        text: shareProblemLine,
        extra: context.shareProblem === "wrong-surface" ? <ShareGuide /> : undefined,
      });
    }
  } else if (phase === "watching" || phase === "offline-watching") {
    if (nudge) turns.push({ id: "nudge", who: "buddy", text: nudgeWords ?? "" });
  } else if (phase === "issue") {
    turns.push({ id: "issue", who: "buddy", text: ISSUE_TEXT });
  }

  const loadingLine = (
    <>
      <Spinner color="current" size="sm" />
      <span>{GETTING_READY_LINE}</span>
    </>
  );

  let actions: ReactNode = null;
  if (phase === "intro" || phase === "reply") {
    actions = modelLoading ? (
      <EndAction onEnd={() => send({ type: "END" })} />
    ) : (
      <Composer
        about="your plan"
        isDisabled={phase === "reply"}
        label="Your plan"
        listening={voice.listening}
        onCancel={voice.cancel}
        onMic={voice.start}
        onSend={(plan) => send({ type: "SUBMIT_PLAN", plan })}
        onSkip={() => send({ type: "SKIP_PLAN" })}
        onEnd={phase === "reply" ? () => send({ type: "END" }) : undefined}
        onStop={voice.stop}
        placeholder={voiceReady ? "Type it, or tap the mic" : "Type it here"}
        secondsLeft={voice.listening ? voice.secondsLeft : undefined}
        skipLabel="Skip"
        tip={SESSION_TIPS.plan}
        voice={voiceReady}
      />
    );
  } else if (phase === "ready") {
    actions = (
      <StartActions onEnd={() => send({ type: "END" })} onStart={() => send({ type: "START" })} />
    );
  } else if (phase === "share" || phase === "share-retry" || phase === "share-continue") {
    actions = (
      <ShareActions
        loading={modelLoading}
        onEnd={() => send({ type: "END" })}
        onShare={() => void run.environment.share.request()}
      />
    );
  } else if (phase === "starting") {
    // The session's record is being claimed and the machine takes no End
    // until that answers, so the button waits too instead of doing nothing
    // when pressed. It keeps its place, so nothing moves.
    actions = <EndAction disabled />;
  } else if (phase === "watching" || phase === "issue" || phase === "offline-watching") {
    actions = (
      <WatchActions
        canOpenWindow={run.environment.pip.supported !== false}
        onEnd={() => send({ type: "END" })}
        onOpenWindow={() => send({ type: "OPEN_BUDDY_WINDOW" })}
      />
    );
  }

  const resting =
    phase === "intro" || phase === "share" ? (
      modelLoading ? (
        loadingLine
      ) : null
    ) : phase === "watching" && !nudge ? (
      <WatchingFor keyNames={keyNames} />
    ) : null;

  // Buddy's window renders into Chrome's own document, so it gets the same
  // props as the tab and sends End through the same actor.
  useEffect(() => {
    run.environment.pip.update(() => (
      <BuddyWindow
        caption={liveReply ?? undefined}
        clock={clock}
        goal={goal}
        look={buddy}
        nudge={nudge ? nudgeKey(nudge) : undefined}
        nudgeText={nudgeWords}
        onEnd={() => {
          send({ type: "END" });
          // End pressed in the window: the end of the session is answered
          // in the tab, so the window closes and the tab comes forward
          // (owner, 2026-11-30). End in the tab leaves the window alone.
          run.environment.pip.close();
          try {
            window.focus();
          } catch {
            // The browser may refuse; the window is closed either way.
          }
        }}
        status={status}
      />
    ));
  });

  if (!started) return null;

  if (phase === "in-progress") {
    return (
      <SessionNotice
        action={<BackToDashboard onNavigate={navigate} />}
        pose="point"
        title="A session is in progress"
      >
        It's open in another tab or on another device. End it there to start a new one.
      </SessionNotice>
    );
  }

  if (phase === "offline") {
    return (
      <SessionNotice
        action={<BackToDashboard onNavigate={navigate} />}
        pose="sleep"
        title="Sessions need a connection"
      >
        You're offline. Start when you're back online; nothing here has started.
      </SessionNotice>
    );
  }

  if (phase === "form") {
    return (
      <SessionNotice
        action={
          <>
            <Button onPress={() => send({ type: "START" })} size="lg" variant="primary">
              Start
            </Button>
            <BackToDashboard onNavigate={navigate} />
          </>
        }
        pose="wave"
        title="Ready when you are"
      >
        Press Start to open the session.
      </SessionNotice>
    );
  }

  if (phase === "ending" || phase === "saving" || phase === "finished") {
    const back = () => void navigate({ to: "/app/dashboard" });
    if (phase === "finished" && context.outcome === "cancelled") {
      return (
        <SessionNotice
          action={<BackToDashboard onNavigate={navigate} />}
          pose="wave"
          title="Session closed"
        >
          {CANCELLED_LINE}
        </SessionNotice>
      );
    }
    const hasAwards = earned !== null && earned.length > 0;
    const finish = () => {
      if (earned === null && canEarn) setDoneWaiting(true);
      else if (hasAwards) setEndStep("awards");
      else if (guest) setEndStep("guest");
      else back();
    };
    const afterAwards = () => {
      if (guest) setEndStep("guest");
      else back();
    };
    return (
      <>
        <EndScreen
          awards={earned ?? []}
          awardsLoading={doneWaiting}
          caption={liveReply ?? undefined}
          captionWaiting={replyWaiting}
          clock={clock}
          cloudLimited={cloudLimit === "watching"}
          context={context}
          look={buddy}
          onAwardsContinue={afterAwards}
          onBack={back}
          onContinue={() => send({ type: "CONTINUE" })}
          onDidFinish={(finished) => send({ type: "DID_FINISH", finished })}
          onDone={finish}
          onEnd={() => send({ type: "END" })}
          onExtend={(minutes) => send({ type: "EXTEND", minutes })}
          onFinishedAnyway={(finishedAnyway) => send({ type: "FINISHED_ANYWAY", finishedAnyway })}
          onGuestLater={back}
          onRetrySave={() => send({ type: "RETRY_SAVE" })}
          onSkipWhatGotInTheWay={() => send({ type: "SKIP_WHAT_GOT_IN_THE_WAY" })}
          onWhatGotInTheWay={(answer) => send({ type: "WHAT_GOT_IN_THE_WAY", answer })}
          online={online}
          phase={endPhase}
          setup={setup}
          step={endStep}
          title={title}
          voice={voice}
          voiceReady={voiceReady}
        />
        {leaveDialog}
      </>
    );
  }

  if (phase === "unknown") {
    return (
      <SessionNotice
        action={<BackToDashboard onNavigate={navigate} />}
        pose="oops"
        title="This session couldn't start"
      >
        Something went wrong before the session began. Start a new one from the dashboard.
      </SessionNotice>
    );
  }

  // Buddy is thinking until its first words are ready to show; those words
  // then take the bubble over while the rest streams (PRD 9.9). A reply that
  // is live with nothing shown yet is still thinking: between the model
  // finishing and its first audio, the stage would otherwise fall back to
  // the intro text while the Share button is already up.
  const thinking =
    phase === "starting" ||
    (captions.live && !showWords) ||
    (captions.text.length === 0 && (phase === "reply" || captions.live));

  return (
    <>
      <SessionStage
        actions={actions}
        buddy={buddy}
        clock={clock}
        loading={modelLoading}
        music={music}
        offline={!online}
        onMusicChange={setMusic}
        resting={resting}
        setup={setup}
        status={status}
        thinking={thinking}
        title={title}
        turns={turns}
      />
      {leaveDialog}
    </>
  );
}

/** The machine's nudge kinds and the window's two lines share one mapping. */
function nudgeKey(nudge: NudgeKind): keyof typeof NUDGE_TEXT {
  return nudge === "idle" ? "idle" : "drift";
}

/**
 * The router holds the navigation while a session record exists, so leaving
 * is a decision the user makes (PRD 9.4). End sends END through the machine
 * and the held navigation proceeds once the record is saved.
 */
function LeaveSessionDialog({
  open,
  onEnd,
  onKeepGoing,
}: {
  open: boolean;
  onEnd: () => void;
  onKeepGoing: () => void;
}) {
  if (!open) return null;
  return (
    <AlertDialog isOpen onOpenChange={(isOpen) => !isOpen && onKeepGoing()}>
      {/* The dialog is opened by the router's held navigation, not a button. */}
      <AlertDialog.Trigger className="hidden" />
      <AlertDialog.Backdrop isKeyboardDismissDisabled={false}>
        <AlertDialog.Container size="sm">
          <AlertDialog.Dialog>
            <AlertDialog.Header>
              <AlertDialog.Heading>End this session?</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p>Leaving ends the session. You can start another when you're ready.</p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button onPress={onKeepGoing} variant="secondary">
                Keep going
              </Button>
              <Button onPress={onEnd} variant="danger">
                End session
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </AlertDialog>
  );
}

function BackToDashboard({ onNavigate }: { onNavigate: ReturnType<typeof useNavigate> }) {
  return (
    <Button onPress={() => void onNavigate({ to: "/app/dashboard" })} variant="secondary">
      Back to dashboard
    </Button>
  );
}

function NoSession() {
  const navigate = useNavigate();
  return (
    <SessionNotice
      action={<BackToDashboard onNavigate={navigate} />}
      pose="sleep"
      title="No session to show"
    >
      Start a session from the dashboard and it will open here.
    </SessionNotice>
  );
}
