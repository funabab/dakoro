import { describe, expect, it } from "vitest";
import {
  canOfferExtension,
  clampDuration,
  DEFAULT_SESSION_CONFIG,
  DEFAULT_SESSION_SETTINGS,
  defaultExtensionMinutes,
  durationSliderSteps,
  extensionLimitMinutes,
  extensionSliderSteps,
  isDurationAllowed,
  isExtensionAllowed,
  modeNudges,
  sessionConfigFromEnv,
} from "./config";
import type { SessionConfig } from "./types";

const tightMax: SessionConfig = { ...DEFAULT_SESSION_CONFIG, maxDurationMinutes: 45 };

describe("session config (PRD Appendix A, 9.4, 9.7)", () => {
  it("matches the Appendix A defaults", () => {
    expect(DEFAULT_SESSION_CONFIG).toMatchObject({
      idleNudgeSeconds: 120,
      focusedOffTaskSeconds: 120,
      lockedInOffTaskFrames: 5,
      lockedInOffTaskSeconds: 60,
      stillFrameIntervalSeconds: 30,
      changeCheckIntervalMs: 1000,
      changeThresholdPercent: 2,
      maxDurationMinutes: 180,
      sessionCapMinutes: 240,
      minExtensionMinutes: 1,
      endPromptReminderSeconds: 300,
      endPromptInterruptSeconds: 60,
      heartbeatSeconds: 60,
      heartbeatTimeoutSeconds: 180,
      judgeTimeoutSeconds: 30,
      callTimeoutSeconds: 30,
      saveMaxAttempts: 5,
      joinWindowMinutes: 10,
    });
    expect(DEFAULT_SESSION_SETTINGS).toMatchObject({
      defaultDurationMinutes: 25,
      defaultMode: "relaxed",
      defaultExtensionMinutes: 10,
      autoOpenPip: true,
      speaksAloud: true,
      musicTrack: "breath",
    });
  });

  it("builds the config from the validated environment", () => {
    const config = sessionConfigFromEnv({
      VITE_IDLE_NUDGE_SECONDS: 90,
      VITE_FOCUSED_OFF_TASK_SECONDS: 100,
      VITE_LOCKED_IN_OFF_TASK_FRAMES: 4,
      VITE_LOCKED_IN_OFF_TASK_SECONDS: 50,
      VITE_STILL_FRAME_INTERVAL_SECONDS: 20,
      VITE_CHANGE_CHECK_INTERVAL_MS: 500,
      VITE_CHANGE_THRESHOLD_PERCENT: 3,
      VITE_MAX_SESSION_MINUTES: 90,
      VITE_SESSION_CAP_MINUTES: 120,
      VITE_END_PROMPT_REMINDER_SECONDS: 240,
      VITE_END_PROMPT_INTERRUPT_SECONDS: 30,
      VITE_HEARTBEAT_SECONDS: 20,
      VITE_HEARTBEAT_TIMEOUT_SECONDS: 60,
      VITE_JUDGE_TIMEOUT_SECONDS: 15,
      VITE_CALL_TIMEOUT_SECONDS: 10,
      VITE_SAVE_MAX_ATTEMPTS: 3,
      VITE_JOIN_WINDOW_MINUTES: 5,
      VITE_SPOKEN_REPLY_LIMIT_SECONDS: 20,
      VITE_AWARD_MIN_SESSION_MINUTES: 5,
    });
    expect(config).toMatchObject({
      idleNudgeSeconds: 90,
      focusedOffTaskSeconds: 100,
      lockedInOffTaskFrames: 4,
      maxDurationMinutes: 90,
      sessionCapMinutes: 120,
      heartbeatSeconds: 20,
      judgeTimeoutSeconds: 15,
      callTimeoutSeconds: 10,
      saveMaxAttempts: 3,
      joinWindowMinutes: 5,
    });
    expect(config.durationSteps).toEqual(DEFAULT_SESSION_CONFIG.durationSteps);
  });

  it("stops the slider at 45 when the maximum is 45", () => {
    expect(durationSliderSteps(tightMax)).toEqual([5, 10, 15, 25, 30, 45]);
  });

  it("stops the slider at 60 even when the maximum is higher", () => {
    expect(durationSliderSteps(DEFAULT_SESSION_CONFIG).at(-1)).toBe(60);
    expect(durationSliderSteps(DEFAULT_SESSION_CONFIG)).toEqual([5, 10, 15, 25, 30, 45, 60]);
  });

  it("accepts 5 to the maximum and refuses 50 when the maximum is 45", () => {
    expect(isDurationAllowed(5, tightMax)).toBe(true);
    expect(isDurationAllowed(4, tightMax)).toBe(false);
    expect(isDurationAllowed(45, tightMax)).toBe(true);
    expect(isDurationAllowed(50, tightMax)).toBe(false);
    expect(isDurationAllowed(180, DEFAULT_SESSION_CONFIG)).toBe(true);
    expect(isDurationAllowed(181, DEFAULT_SESSION_CONFIG)).toBe(false);
    expect(isDurationAllowed(25.5, DEFAULT_SESSION_CONFIG)).toBe(false);
  });

  it("clamps a default duration to the accepted range", () => {
    expect(clampDuration(25, DEFAULT_SESSION_CONFIG)).toBe(25);
    expect(clampDuration(1, DEFAULT_SESSION_CONFIG)).toBe(5);
    expect(clampDuration(500, DEFAULT_SESSION_CONFIG)).toBe(180);
    expect(clampDuration(Number.NaN, DEFAULT_SESSION_CONFIG)).toBe(5);
  });

  it("limits an extension to the time left under the cap", () => {
    expect(extensionLimitMinutes(25, DEFAULT_SESSION_CONFIG)).toBe(180);
    expect(extensionLimitMinutes(230, DEFAULT_SESSION_CONFIG)).toBe(10);
    expect(extensionLimitMinutes(236, DEFAULT_SESSION_CONFIG)).toBe(4);
    expect(extensionLimitMinutes(300, DEFAULT_SESSION_CONFIG)).toBe(0);
    expect(canOfferExtension(235, DEFAULT_SESSION_CONFIG)).toBe(true);
    expect(canOfferExtension(239, DEFAULT_SESSION_CONFIG)).toBe(true);
    expect(canOfferExtension(240, DEFAULT_SESSION_CONFIG)).toBe(false);
  });

  it("uses the duration steps for the extension picker, limited by the cap", () => {
    expect(extensionSliderSteps(190, DEFAULT_SESSION_CONFIG)).toEqual([5, 10, 15, 25, 30, 45]);
    expect(isExtensionAllowed(45, 190, DEFAULT_SESSION_CONFIG)).toBe(true);
    expect(isExtensionAllowed(50, 190, DEFAULT_SESSION_CONFIG)).toBe(true);
    expect(isExtensionAllowed(51, 190, DEFAULT_SESSION_CONFIG)).toBe(false);
    expect(isExtensionAllowed(2, 190, DEFAULT_SESSION_CONFIG)).toBe(true);
    expect(isExtensionAllowed(0, 190, DEFAULT_SESSION_CONFIG)).toBe(false);
  });

  it("clamps the default extension to what the cap allows", () => {
    expect(defaultExtensionMinutes(10, 25, DEFAULT_SESSION_CONFIG)).toBe(10);
    expect(defaultExtensionMinutes(10, 233, DEFAULT_SESSION_CONFIG)).toBe(7);
    expect(defaultExtensionMinutes(10, 300, DEFAULT_SESSION_CONFIG)).toBe(0);
  });

  it("knows which modes nudge", () => {
    expect(modeNudges("relaxed")).toBe(false);
    expect(modeNudges("focused")).toBe(true);
    expect(modeNudges("locked-in")).toBe(true);
  });
});
