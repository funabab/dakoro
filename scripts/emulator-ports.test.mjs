import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  autoPortOffset,
  E2E_SERVER_BASE_PORT,
  EMULATOR_BASE_PORTS,
  e2eServerPort,
  emulatorPorts,
  resolvePortOffset,
  shiftedConfig,
} from "./emulator-ports.mjs";

describe("emulator port offset", () => {
  it("keeps today's ports when the variable is unset or empty", () => {
    expect(resolvePortOffset(undefined)).toBe(0);
    expect(resolvePortOffset("")).toBe(0);
    expect(emulatorPorts(0)).toEqual(EMULATOR_BASE_PORTS);
  });

  it("shifts every emulator by a numeric offset", () => {
    expect(resolvePortOffset("3000")).toBe(3000);
    expect(emulatorPorts(3000)).toEqual({
      ui: 7000,
      hub: 7400,
      logging: 7500,
      firestore: 11080,
      auth: 12099,
    });
  });

  it("derives a stable auto offset from the worktree path", () => {
    expect(resolvePortOffset("auto", "/Users/a/project")).toBe(13000);
    expect(autoPortOffset("/Users/a/project/worktrees/one")).toBe(17000);
    expect(autoPortOffset("/Users/a/project/worktrees/two")).toBe(44000);
    expect(autoPortOffset("/Users/a/project/worktrees/one")).toBe(
      autoPortOffset("/Users/a/project/worktrees/one"),
    );
  });

  it("rejects a value that is neither a 1,000 block nor auto", () => {
    expect(() => resolvePortOffset("worktree")).toThrow(/DAKORO_EMULATOR_PORT_OFFSET/);
    expect(() => resolvePortOffset("250")).toThrow(/multiple of 1000/);
    expect(() => resolvePortOffset("-1000")).toThrow(/DAKORO_EMULATOR_PORT_OFFSET/);
  });

  it("refuses an offset that pushes a port above 65535", () => {
    expect(() => emulatorPorts(60_000)).toThrow(/above 65535/);
  });

  it("refuses a block where a port is one browsers and fetch reject", () => {
    // 2,000 would put the UI on 6,000 and Firestore on 10,080.
    expect(() => emulatorPorts(2000)).toThrow(/browsers refuse/);
  });

  it("moves the e2e dev server away from every emulator port", () => {
    expect(e2eServerPort(0)).toBe(E2E_SERVER_BASE_PORT);
    expect(e2eServerPort(3000)).toBe(6700);
  });

  it("writes a temporary config with every emulator port shifted", () => {
    const config = shiftedConfig(
      {
        hosting: { public: "dist/client" },
        firestore: { rules: "firestore.rules", indexes: "firestore.indexes.json" },
        emulators: { auth: { port: 9099 }, firestore: { port: 8080 }, ui: { enabled: true } },
      },
      emulatorPorts(3000),
    );

    expect(config.emulators).toMatchObject({
      auth: { port: 12099 },
      firestore: { port: 11080 },
      ui: { enabled: true, port: 7000 },
      hub: { port: 7400 },
      logging: { port: 7500 },
    });
    // The copy lives in the system temp directory, so paths must be absolute.
    expect(config.firestore?.rules).toBe(resolve("firestore.rules"));
    expect(config.firestore?.indexes).toBe(resolve("firestore.indexes.json"));
    expect(config.hosting?.public).toBe(resolve("dist/client"));
  });
});
