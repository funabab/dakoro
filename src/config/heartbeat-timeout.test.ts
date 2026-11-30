import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_SESSION_CONFIG } from "~/features/session/machine/config";
import { envSchema } from "./env";

// The heartbeat timeout lives in three places that must agree: the rules
// (which can't read settings), the environment default and the machine default
// (TECH-STACK 8.1).
describe("heartbeat timeout", () => {
  it("matches between firestore.rules, VITE_HEARTBEAT_TIMEOUT_SECONDS and the machine", () => {
    const rules = readFileSync("firestore.rules", "utf8");
    const match = rules.match(/function heartbeatTimeoutMs\(\)\s*\{\s*return\s+(\d+);/);
    expect(match, "heartbeatTimeoutMs() not found in firestore.rules").not.toBeNull();

    const seconds = envSchema.shape.VITE_HEARTBEAT_TIMEOUT_SECONDS.parse(undefined);
    expect(Number(match?.[1])).toBe(seconds * 1000);
    expect(DEFAULT_SESSION_CONFIG.heartbeatTimeoutSeconds).toBe(seconds);
  });
});
