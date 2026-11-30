import { describe, expect, it } from "vitest";
import { DEFAULT_SESSION_CONFIG } from "./config";
import { isHeartbeatStale } from "./heartbeat";

describe("session heartbeat (PRD 9.7)", () => {
  it("is not stale before three minutes", () => {
    expect(isHeartbeatStale(0, 0, 179_999, DEFAULT_SESSION_CONFIG)).toBe(false);
  });

  it("is stale at three minutes without an update", () => {
    expect(isHeartbeatStale(0, 0, 180_000, DEFAULT_SESSION_CONFIG)).toBe(true);
  });

  it("uses the last heartbeat when there is one", () => {
    expect(isHeartbeatStale(60_000, 0, 240_000, DEFAULT_SESSION_CONFIG)).toBe(true);
    expect(isHeartbeatStale(120_000, 0, 240_000, DEFAULT_SESSION_CONFIG)).toBe(false);
  });

  it("treats a record with no heartbeat yet as stale after the timeout", () => {
    expect(isHeartbeatStale(null, 0, 240_000, DEFAULT_SESSION_CONFIG)).toBe(true);
  });
});
