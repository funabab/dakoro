import { modeNudges } from "./config";
import { NUDGE_LINES } from "./messages";
import type {
  BuddyEmoji,
  FrameVerdict,
  NudgeKind,
  SessionConfig,
  SessionLogEntry,
  SessionMode,
  WatchProgress,
} from "./types";

/** A nudge to log, and whether the user sees or hears it for the first time. */
export interface NudgeEffect {
  type: "nudge";
  nudge: NudgeKind;
  /** The line the user sees; absent on a repeat that only goes to the judge. */
  line: string | null;
}

export interface WatchUpdate {
  watch: WatchProgress;
  log: SessionLogEntry[];
  effects: NudgeEffect[];
}

/** A fresh counter set. `null` mode is an offline session (no emoji). */
export function createWatchProgress(mode: SessionMode | null): WatchProgress {
  return {
    offTaskFrames: 0,
    offTaskMs: 0,
    offTaskSince: null,
    offTaskStreakNudges: 0,
    offTaskNudges: 0,
    idleStreakNudges: 0,
    idleNudges: 0,
    nudge: null,
    emoji: mode === null ? null : "calm",
  };
}

/**
 * The emoji for the current off-task streak (PRD 9.6).
 * // PRD 9.6: the PRD names calm -> curious -> thinking -> talking but not
 * their frame thresholds. The simplest reading: calm with no off-task
 * streak, curious at one frame, thinking from two, talking while a nudge is
 * visible. Relaxed stays calm.
 */
export function emojiFor(watch: WatchProgress, mode: SessionMode | null): BuddyEmoji | null {
  if (mode === null) return null;
  if (!modeNudges(mode)) return "calm";
  if (watch.nudge !== null) return "talking";
  if (watch.offTaskFrames === 0) return "calm";
  if (watch.offTaskFrames === 1) return "curious";
  return "thinking";
}

function addElapsed(watch: WatchProgress, now: number): number {
  if (watch.offTaskSince === null) return watch.offTaskMs;
  return watch.offTaskMs + Math.max(0, now - watch.offTaskSince);
}

/**
 * The nudge thresholds (PRD 9.6, Appendix A):
 * - Focused: 2 minutes off task in a row.
 * - Locked in: 5 off-task frames or 1 minute, whichever comes first, and
 *   never on the first frame.
 * A repeat nudge appears after another full threshold of the same streak.
 * Only off-task nudges are logged here; idle has its own counters.
 */
function offTaskNudgeDue(
  watch: WatchProgress,
  mode: SessionMode | null,
  config: SessionConfig,
): boolean {
  if (mode === null || !modeNudges(mode)) return false;
  if (mode === "focused") {
    const thresholdMs = (watch.offTaskStreakNudges + 1) * config.focusedOffTaskSeconds * 1000;
    return watch.offTaskMs >= thresholdMs;
  }
  if (watch.offTaskFrames <= 1) return false;
  const frameThreshold = (watch.offTaskStreakNudges + 1) * config.lockedInOffTaskFrames;
  const timeThresholdMs = (watch.offTaskStreakNudges + 1) * config.lockedInOffTaskSeconds * 1000;
  return watch.offTaskFrames >= frameThreshold || watch.offTaskMs >= timeThresholdMs;
}

/**
 * Counts one Nano reading. Unsure frames add nothing and reset nothing, so
 * they can never cause a nudge (PRD 9.6). The caller handles the idle timer
 * resetting on a changed frame.
 */
export function applyFrame(input: {
  watch: WatchProgress;
  log: SessionLogEntry[];
  verdict: FrameVerdict;
  note?: string;
  now: number;
  mode: SessionMode | null;
  config: SessionConfig;
}): WatchUpdate {
  const { verdict, note, now, mode, config } = input;
  let log = input.log;
  const effects: NudgeEffect[] = [];
  const watch: WatchProgress = { ...input.watch };

  const append = (entry: SessionLogEntry) => {
    log = [...log, entry];
  };

  if (verdict === "on-task") {
    if (watch.offTaskFrames > 0) append({ kind: "on-task", at: now });
    watch.offTaskFrames = 0;
    watch.offTaskMs = 0;
    watch.offTaskSince = null;
    watch.offTaskStreakNudges = 0;
    watch.nudge = null;
  } else if (verdict === "unsure") {
    // Neither adds to the count nor resets it; time stops until the next
    // off-task frame (PRD 9.6).
    watch.offTaskMs = addElapsed(watch, now);
    watch.offTaskSince = null;
  } else {
    if (watch.offTaskFrames === 0) {
      append(
        note === undefined ? { kind: "off-task", at: now } : { kind: "off-task", at: now, note },
      );
    }
    watch.offTaskMs = addElapsed(watch, now);
    watch.offTaskSince = now;
    watch.offTaskFrames += 1;

    if (offTaskNudgeDue(watch, mode, config)) {
      watch.offTaskStreakNudges += 1;
      watch.offTaskNudges += 1;
      const visible = watch.offTaskStreakNudges === 1;
      watch.nudge = "off-task";
      append({
        kind: "nudge",
        at: now,
        nudge: "off-task",
        count: watch.offTaskStreakNudges,
      });
      effects.push({
        type: "nudge",
        nudge: "off-task",
        line: visible ? NUDGE_LINES["off-task"] : null,
      });
    }
  }

  watch.emoji = emojiFor(watch, mode);
  return { watch, log, effects };
}

/**
 * The screen has not changed for the idle time: log idle, not off task
 * (PRD 9.6). Focused and Locked in show the idle nudge at once; Relaxed only
 * logs it. The first idle nudge is visible; repeats are for the judge only.
 * // PRD 9.6: the idle setting is also when the idle stretch begins, so the
 * idle nudge appears as soon as the stretch is detected.
 */
export function beginIdle(input: {
  watch: WatchProgress;
  log: SessionLogEntry[];
  now: number;
  mode: SessionMode | null;
}): WatchUpdate {
  const { now, mode } = input;
  let log = [...input.log, { kind: "idle-start", at: now } satisfies SessionLogEntry];
  const watch: WatchProgress = {
    ...input.watch,
    offTaskFrames: 0,
    offTaskMs: 0,
    offTaskSince: null,
    offTaskStreakNudges: 0,
    nudge: null,
    idleStreakNudges: 0,
  };
  const effects: NudgeEffect[] = [];

  if (mode !== null && modeNudges(mode)) {
    watch.idleStreakNudges = 1;
    watch.idleNudges += 1;
    watch.nudge = "idle";
    log = [...log, { kind: "nudge", at: now, nudge: "idle", count: watch.idleStreakNudges }];
    effects.push({ type: "nudge", nudge: "idle", line: NUDGE_LINES.idle });
  }

  watch.emoji = emojiFor(watch, mode);
  return { watch, log, effects };
}

/** Another full idle threshold: log a nudge, change nothing the user sees. */
export function repeatIdle(input: {
  watch: WatchProgress;
  log: SessionLogEntry[];
  now: number;
  mode: SessionMode | null;
}): WatchUpdate {
  const { now, mode } = input;
  if (mode === null || !modeNudges(mode)) {
    return { watch: input.watch, log: input.log, effects: [] };
  }
  const watch: WatchProgress = {
    ...input.watch,
    idleStreakNudges: input.watch.idleStreakNudges + 1,
    idleNudges: input.watch.idleNudges + 1,
    nudge: "idle",
  };
  watch.emoji = emojiFor(watch, mode);
  return {
    watch,
    log: [...input.log, { kind: "nudge", at: now, nudge: "idle", count: watch.idleStreakNudges }],
    effects: [],
  };
}

/** The screen changed: the idle stretch ends and its text clears (PRD 9.6). */
export function endIdle(input: {
  watch: WatchProgress;
  log: SessionLogEntry[];
  now: number;
  mode: SessionMode | null;
}): WatchUpdate {
  const watch: WatchProgress = {
    ...input.watch,
    idleStreakNudges: 0,
    nudge: null,
  };
  watch.emoji = emojiFor(watch, input.mode);
  return {
    watch,
    log: [...input.log, { kind: "idle-end", at: input.now }],
    effects: [],
  };
}
