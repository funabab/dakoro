import type { Env } from "~/config/env";
import { DEFAULT_MUSIC_PRESET } from "../music/presets";
import type { SessionConfig, SessionMode, SessionSettings } from "./types";

/**
 * Every timing the session machine uses (PRD Appendix A). This is the one
 * source those numbers come from: the machine reads them from its input, so a
 * state never contains a hard-coded duration.
 *
 * The values repeat the environment schema's defaults on purpose. The schema
 * is the source for the app; this object is the source for tests and for a
 * machine created without the validated environment.
 */
export const DEFAULT_SESSION_CONFIG: SessionConfig = {
  durationSteps: [5, 10, 15, 25, 30, 45, 60],
  minDurationMinutes: 5,
  maxDurationMinutes: 180,
  sessionCapMinutes: 240,
  minExtensionMinutes: 1,

  idleNudgeSeconds: 120,
  focusedOffTaskSeconds: 120,
  lockedInOffTaskFrames: 5,
  lockedInOffTaskSeconds: 60,

  stillFrameIntervalSeconds: 30,
  changeCheckIntervalMs: 1000,
  changeThresholdPercent: 2,

  endPromptReminderSeconds: 300,
  endPromptInterruptSeconds: 60,
  heartbeatSeconds: 60,
  // Do not lower: even a Worker can stall for ~45s in a frozen hidden tab,
  // and the three-minute timeout is the safety net that covers it (TECH-STACK
  // 5.1). It must match VITE_HEARTBEAT_TIMEOUT_SECONDS and firestore.rules.
  heartbeatTimeoutSeconds: 180,
  judgeTimeoutSeconds: 30,
  callTimeoutSeconds: 30,
  saveMaxAttempts: 5,

  joinWindowMinutes: 10,
  spokenReplyLimitSeconds: 30,
  awardMinSessionMinutes: 10,
};

/** The PRD 9.15 session defaults, used when no account settings are passed. */
export const DEFAULT_SESSION_SETTINGS: SessionSettings = {
  defaultDurationMinutes: 25,
  defaultMode: "relaxed",
  defaultExtensionMinutes: 10,
  autoOpenPip: true,
  speaksAloud: true,
  voiceInputAvailable: true,
  conversation: true,
  buddyVoice: "default",
  musicTrack: DEFAULT_MUSIC_PRESET,
};

/** Builds the machine's config from the validated environment (TECH-STACK 9). */
export function sessionConfigFromEnv(
  env: Pick<
    Env,
    | "VITE_IDLE_NUDGE_SECONDS"
    | "VITE_FOCUSED_OFF_TASK_SECONDS"
    | "VITE_LOCKED_IN_OFF_TASK_FRAMES"
    | "VITE_LOCKED_IN_OFF_TASK_SECONDS"
    | "VITE_STILL_FRAME_INTERVAL_SECONDS"
    | "VITE_CHANGE_CHECK_INTERVAL_MS"
    | "VITE_CHANGE_THRESHOLD_PERCENT"
    | "VITE_MAX_SESSION_MINUTES"
    | "VITE_SESSION_CAP_MINUTES"
    | "VITE_END_PROMPT_REMINDER_SECONDS"
    | "VITE_END_PROMPT_INTERRUPT_SECONDS"
    | "VITE_HEARTBEAT_SECONDS"
    | "VITE_HEARTBEAT_TIMEOUT_SECONDS"
    | "VITE_JUDGE_TIMEOUT_SECONDS"
    | "VITE_CALL_TIMEOUT_SECONDS"
    | "VITE_SAVE_MAX_ATTEMPTS"
    | "VITE_JOIN_WINDOW_MINUTES"
    | "VITE_SPOKEN_REPLY_LIMIT_SECONDS"
    | "VITE_AWARD_MIN_SESSION_MINUTES"
  >,
): SessionConfig {
  return {
    ...DEFAULT_SESSION_CONFIG,
    idleNudgeSeconds: env.VITE_IDLE_NUDGE_SECONDS,
    focusedOffTaskSeconds: env.VITE_FOCUSED_OFF_TASK_SECONDS,
    lockedInOffTaskFrames: env.VITE_LOCKED_IN_OFF_TASK_FRAMES,
    lockedInOffTaskSeconds: env.VITE_LOCKED_IN_OFF_TASK_SECONDS,
    stillFrameIntervalSeconds: env.VITE_STILL_FRAME_INTERVAL_SECONDS,
    changeCheckIntervalMs: env.VITE_CHANGE_CHECK_INTERVAL_MS,
    changeThresholdPercent: env.VITE_CHANGE_THRESHOLD_PERCENT,
    maxDurationMinutes: env.VITE_MAX_SESSION_MINUTES,
    sessionCapMinutes: env.VITE_SESSION_CAP_MINUTES,
    endPromptReminderSeconds: env.VITE_END_PROMPT_REMINDER_SECONDS,
    endPromptInterruptSeconds: env.VITE_END_PROMPT_INTERRUPT_SECONDS,
    heartbeatSeconds: env.VITE_HEARTBEAT_SECONDS,
    heartbeatTimeoutSeconds: env.VITE_HEARTBEAT_TIMEOUT_SECONDS,
    judgeTimeoutSeconds: env.VITE_JUDGE_TIMEOUT_SECONDS,
    callTimeoutSeconds: env.VITE_CALL_TIMEOUT_SECONDS,
    saveMaxAttempts: env.VITE_SAVE_MAX_ATTEMPTS,
    joinWindowMinutes: env.VITE_JOIN_WINDOW_MINUTES,
    spokenReplyLimitSeconds: env.VITE_SPOKEN_REPLY_LIMIT_SECONDS,
    awardMinSessionMinutes: env.VITE_AWARD_MIN_SESSION_MINUTES,
  };
}

/** True for a whole number of minutes accepted by the manual input (PRD 9.4). */
export function isDurationAllowed(minutes: number, config: SessionConfig): boolean {
  return (
    Number.isInteger(minutes) &&
    minutes >= config.minDurationMinutes &&
    minutes <= config.maxDurationMinutes
  );
}

/**
 * The slider's steps (PRD 9.4): the fixed steps, the top step capped at 60 (or
 * the maximum if lower), and never below the minimum or above the maximum.
 */
export function durationSliderSteps(config: SessionConfig): number[] {
  const top = Math.min(60, config.maxDurationMinutes);
  return config.durationSteps.filter(
    (minutes) => minutes >= config.minDurationMinutes && minutes <= top,
  );
}

/** The default duration, clamped to the accepted range. */
export function clampDuration(minutes: number, config: SessionConfig): number {
  if (!Number.isFinite(minutes)) return config.minDurationMinutes;
  return Math.min(
    config.maxDurationMinutes,
    Math.max(config.minDurationMinutes, Math.round(minutes)),
  );
}

/**
 * How much time is left under the session cap (PRD 9.7). The picker offers
 * the same steps, but never more than this.
 */
export function extensionLimitMinutes(plannedMinutes: number, config: SessionConfig): number {
  return Math.max(
    0,
    Math.min(config.maxDurationMinutes, config.sessionCapMinutes - plannedMinutes),
  );
}

/**
 * True when the cap still leaves any room for an extension (PRD 9.7).
 * // PRD 9.7: the acceptance extends by 2 minutes, although setup's manual
 * input starts at 5. The explicit acceptance wins: extensions accept any
 * whole minute from 1, while the setup duration keeps its 5-minute minimum.
 */
export function canOfferExtension(plannedMinutes: number, config: SessionConfig): boolean {
  return extensionLimitMinutes(plannedMinutes, config) >= config.minExtensionMinutes;
}

/** The extension slider's steps: the duration steps, limited by the cap. */
export function extensionSliderSteps(plannedMinutes: number, config: SessionConfig): number[] {
  const top = Math.min(60, extensionLimitMinutes(plannedMinutes, config));
  return config.durationSteps.filter(
    (minutes) => minutes >= config.minDurationMinutes && minutes <= top,
  );
}

/** True for an extension the cap allows (PRD 9.7). */
export function isExtensionAllowed(
  minutes: number,
  plannedMinutes: number,
  config: SessionConfig,
): boolean {
  return (
    Number.isInteger(minutes) &&
    minutes >= config.minExtensionMinutes &&
    minutes <= extensionLimitMinutes(plannedMinutes, config)
  );
}

/** The extension offered by default, clamped to what the cap allows. */
export function defaultExtensionMinutes(
  settingMinutes: number,
  plannedMinutes: number,
  config: SessionConfig,
): number {
  const limit = extensionLimitMinutes(plannedMinutes, config);
  return Math.max(0, Math.min(settingMinutes, limit));
}

/** True if the mode nudges at all (PRD 9.6). */
export function modeNudges(mode: SessionMode): boolean {
  return mode !== "relaxed";
}

/** Converts a minute duration to the machine's milliseconds. */
export function minutesToMs(minutes: number): number {
  return minutes * 60_000;
}
