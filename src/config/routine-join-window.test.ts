import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { envSchema } from "./env";

// The join window lives in two places that must agree: the rules (which can't
// read settings) and the environment default (TECH-STACK 8.1, PRD 9.11).
describe("routine join window", () => {
  it("matches between firestore.rules and VITE_JOIN_WINDOW_MINUTES", () => {
    const rules = readFileSync("firestore.rules", "utf8");
    const match = rules.match(/function routineJoinWindowMs\(\)\s*\{\s*return\s+(\d+);/);
    expect(match, "routineJoinWindowMs() not found in firestore.rules").not.toBeNull();

    const minutes = envSchema.shape.VITE_JOIN_WINDOW_MINUTES.parse(undefined);
    expect(Number(match?.[1])).toBe(minutes * 60_000);
  });
});
