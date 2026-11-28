import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { envSchema } from "./env";

// The time zone change limit lives in two places that must agree (TECH-STACK 8.1).
describe("time zone change interval", () => {
  it("matches between firestore.rules and VITE_TIME_ZONE_CHANGE_DAYS", () => {
    const rules = readFileSync("firestore.rules", "utf8");
    const match = rules.match(/function timeZoneChangeDays\(\)\s*\{\s*return\s+(\d+);/);
    expect(match, "timeZoneChangeDays() not found in firestore.rules").not.toBeNull();
    const defaults = envSchema.shape.VITE_TIME_ZONE_CHANGE_DAYS.parse(undefined);
    expect(Number(match?.[1])).toBe(defaults);
  });
});
