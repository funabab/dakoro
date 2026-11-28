import { describe, expect, it } from "vitest";
import { parseEnv } from "./env";

const firebase = {
  VITE_FIREBASE_API_KEY: "key",
  VITE_FIREBASE_AUTH_DOMAIN: "demo.firebaseapp.com",
  VITE_FIREBASE_PROJECT_ID: "demo",
  VITE_FIREBASE_STORAGE_BUCKET: "demo.firebasestorage.app",
  VITE_FIREBASE_MESSAGING_SENDER_ID: "1",
  VITE_FIREBASE_APP_ID: "1:1:web:1",
  VITE_RECAPTCHA_SITE_KEY: "site-key",
};

describe("parseEnv", () => {
  it("applies the developer-setting defaults", () => {
    const env = parseEnv(firebase);
    expect(env.VITE_JUDGE_MODEL).toBe("gemini-3.5-flash-lite");
    expect(env.VITE_JOIN_WINDOW_MINUTES).toBe(10);
    expect(env.VITE_SESSION_CAP_MINUTES).toBe(240);
    expect(env.VITE_CHANGE_THRESHOLD_PERCENT).toBe(2);
    expect(env.VITE_USE_EMULATORS).toBe(false);
  });

  it("reads overrides from strings", () => {
    const env = parseEnv({
      ...firebase,
      VITE_IDLE_NUDGE_SECONDS: "90",
      VITE_APPCHECK_DEBUG: "true",
    });
    expect(env.VITE_IDLE_NUDGE_SECONDS).toBe(90);
    expect(env.VITE_APPCHECK_DEBUG).toBe(true);
  });

  it("fails when a Firebase value is missing", () => {
    const { VITE_FIREBASE_PROJECT_ID: _omitted, ...rest } = firebase;
    expect(() => parseEnv(rest)).toThrow(/VITE_FIREBASE_PROJECT_ID/);
  });

  it("fails on an invalid timing value", () => {
    expect(() => parseEnv({ ...firebase, VITE_HEARTBEAT_SECONDS: "-5" })).toThrow(
      /VITE_HEARTBEAT_SECONDS/,
    );
  });
});
