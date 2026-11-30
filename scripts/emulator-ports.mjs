// Runs the Firebase emulators on ports unique to this worktree, so two agents
// never queue on one emulator. `DAKORO_EMULATOR_PORT_OFFSET` is opt-in:
// unset means today's ports, a number shifts every port by that much, and
// "auto" derives a stable offset from the worktree path.
//
// The wrapper generates a temporary firebase.json with every emulator port
// shifted (the file paths become absolute because the copy lives outside the
// repository), then starts the requested command through `firebase
// emulators:exec` or `firebase emulators:start`. The subprocess gets the
// matching emulator host variables, and Playwright's dev server port follows
// the same offset.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const project = "demo-dakoro";

export const EMULATOR_BASE_PORTS = Object.freeze({
  ui: 4000,
  hub: 4400,
  logging: 4500,
  firestore: 8080,
  auth: 9099,
});
export const E2E_SERVER_BASE_PORT = 3400;
// Every emulator port shifts by a whole 1,000-port block. The bases sit
// 100-5,099 ports apart and no pair differs by exactly 1,000, so two offsets
// that are multiples of 1,000 can never land on the same port.
const OFFSET_STEP = 1000;
const AUTO_OFFSET_BLOCKS = 49;
const MAX_PORT = 65_535;
// With an offset, the e2e server moves to a residue (700) that no emulator
// port uses, so it cannot collide with another worktree's emulators either.
const E2E_SERVER_SHIFTED_BASE_PORT = E2E_SERVER_BASE_PORT + 300;
// Ports browsers and `fetch` refuse (the Fetch standard's bad-port list).
// 6,000 and 10,080 would otherwise appear at some offsets.
const BLOCKED_PORTS = new Set([
  1, 7, 9, 11, 13, 15, 17, 19, 20, 21, 22, 23, 25, 37, 42, 43, 53, 69, 77, 79, 87, 95, 101, 102,
  103, 104, 109, 110, 111, 113, 115, 117, 119, 123, 135, 137, 139, 143, 161, 179, 389, 427, 465,
  512, 513, 514, 515, 526, 530, 531, 532, 540, 548, 554, 556, 563, 587, 601, 636, 989, 990, 993,
  995, 1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668,
  6669, 6679, 6697, 10080,
]);

function isBlockedPort(port) {
  return BLOCKED_PORTS.has(port);
}

function portsFor(offset) {
  const ports = {};
  for (const [name, port] of Object.entries(EMULATOR_BASE_PORTS)) {
    ports[name] = port + offset;
  }
  return ports;
}

// The auto offsets skip blocks where an emulator would land on a blocked port.
const AUTO_OFFSETS = (() => {
  const offsets = [];
  for (let block = 1; block <= AUTO_OFFSET_BLOCKS; block++) {
    const offset = block * OFFSET_STEP;
    if (Object.values(portsFor(offset)).every((port) => !isBlockedPort(port))) {
      offsets.push(offset);
    }
  }
  return offsets;
})();

/**
 * A stable offset for a worktree path. Two checkouts of the same project get
 * different offsets (about a 1-in-48 chance of a clash for two, more as worktrees add up), and the same path
 * always gets the same one, so a restart reuses the same ports.
 */
export function autoPortOffset(worktreePath) {
  const digest = createHash("sha256").update(worktreePath).digest();
  return AUTO_OFFSETS[digest.readUInt32BE(0) % AUTO_OFFSETS.length];
}

/**
 * The numeric offset for this process: 0 when unset, a multiple of 1,000, or
 * "auto". Smaller shifts are refused because they can land on a port another
 * worktree's emulator already holds.
 */
export function resolvePortOffset(
  value = process.env.DAKORO_EMULATOR_PORT_OFFSET,
  worktreePath = repoRoot,
) {
  const raw = (value ?? "").trim();
  if (raw === "") return 0;
  if (raw === "auto") return autoPortOffset(worktreePath);
  if (!/^\d+$/.test(raw)) {
    throw new Error(
      `DAKORO_EMULATOR_PORT_OFFSET must be a multiple of ${OFFSET_STEP} or "auto", not "${raw}".`,
    );
  }
  const offset = Number(raw);
  if (offset % OFFSET_STEP !== 0) {
    throw new Error(
      `DAKORO_EMULATOR_PORT_OFFSET must be a multiple of ${OFFSET_STEP}, not ${offset}.`,
    );
  }
  return offset;
}

/** Every emulator port, shifted by the offset. */
export function emulatorPorts(offset = 0) {
  const ports = portsFor(offset);
  for (const [name, port] of Object.entries(ports)) {
    if (port > MAX_PORT) {
      throw new Error(`Emulator port offset ${offset} puts ${name} on ${port}, above ${MAX_PORT}.`);
    }
    if (isBlockedPort(port)) {
      throw new Error(
        `Emulator port offset ${offset} puts ${name} on ${port}, a port browsers refuse. ` +
          "Choose another multiple of 1,000.",
      );
    }
  }
  return ports;
}

/** Playwright's dev server port for this offset, so parallel runs don't collide. */
export function e2eServerPort(offset = 0) {
  return offset === 0 ? E2E_SERVER_BASE_PORT : E2E_SERVER_SHIFTED_BASE_PORT + offset;
}

/**
 * A copy of firebase.json with every emulator port shifted, and file paths
 * made absolute so the copy can live in the system temp directory.
 */
export function shiftedConfig(baseConfig, ports) {
  const absolute = (value) => (value ? resolve(repoRoot, value) : value);
  return {
    ...baseConfig,
    hosting: baseConfig.hosting
      ? { ...baseConfig.hosting, public: absolute(baseConfig.hosting.public) }
      : undefined,
    firestore: baseConfig.firestore
      ? {
          ...baseConfig.firestore,
          rules: absolute(baseConfig.firestore.rules),
          indexes: absolute(baseConfig.firestore.indexes),
        }
      : undefined,
    emulators: {
      ...baseConfig.emulators,
      auth: { ...baseConfig.emulators?.auth, port: ports.auth },
      firestore: { ...baseConfig.emulators?.firestore, port: ports.firestore },
      ui: {
        ...baseConfig.emulators?.ui,
        enabled: baseConfig.emulators?.ui?.enabled ?? true,
        port: ports.ui,
      },
      hub: { ...baseConfig.emulators?.hub, port: ports.hub },
      logging: { ...baseConfig.emulators?.logging, port: ports.logging },
    },
  };
}

/** Writes the shifted config to a temp directory; call `cleanup` when done. */
export function writeShiftedConfig(offset) {
  const ports = emulatorPorts(offset);
  const directory = mkdtempSync(join(tmpdir(), "dakoro-emulators-"));
  const path = join(directory, "firebase.json");
  const baseConfig = JSON.parse(readFileSync(join(repoRoot, "firebase.json"), "utf8"));
  writeFileSync(path, `${JSON.stringify(shiftedConfig(baseConfig, ports), null, 2)}\n`);
  return { path, ports, cleanup: () => rmSync(directory, { recursive: true, force: true }) };
}

function emulatorEnv(offset, ports) {
  return {
    ...process.env,
    DAKORO_EMULATOR_PORT_OFFSET: String(offset),
    GCLOUD_PROJECT: project,
    VITE_USE_EMULATORS: "true",
    VITE_FIREBASE_PROJECT_ID: project,
    VITE_AUTH_EMULATOR_HOST: `127.0.0.1:${ports.auth}`,
    VITE_FIRESTORE_EMULATOR_HOST: `127.0.0.1:${ports.firestore}`,
    DAKORO_E2E_PORT: String(e2eServerPort(offset)),
  };
}

const COMMANDS = {
  rules: {
    only: "firestore",
    script: "vitest run --config vitest.rules.config.ts",
    ports: ["firestore"],
  },
  e2e: { only: "auth,firestore", script: "playwright test", ports: ["auth", "firestore"] },
  start: { script: null, ports: ["auth", "firestore", "ui"] },
};

const shellQuote = (value) => `'${value.replaceAll("'", "'\\''")}'`;

function firebaseArgs(action, configPath, extraArgs) {
  const config = ["--config", configPath, "--project", project];
  if (action === "start") return ["emulators:start", ...config];
  const command = COMMANDS[action];
  const script = [command.script, ...extraArgs.map(shellQuote)].join(" ");
  return ["emulators:exec", "--only", command.only, ...config, script];
}

export function run(action, extraArgs = []) {
  const command = COMMANDS[action];
  if (!command) {
    throw new Error(`Unknown command "${action}". Use rules, e2e or start.`);
  }
  const offset = resolvePortOffset();
  const { path, ports, cleanup } = writeShiftedConfig(offset);
  const shown = command.ports.map((name) => `${name} :${ports[name]}`).join(", ");
  const server = action === "start" ? "" : ` E2E dev server :${e2eServerPort(offset)}.`;
  console.log(`Emulators (offset ${offset}): ${shown}.${server}`);

  const child = spawn("firebase", firebaseArgs(action, path, extraArgs), {
    cwd: repoRoot,
    env: emulatorEnv(offset, ports),
    stdio: "inherit",
  });
  const stop = (signal) => child.kill(signal);
  process.once("SIGINT", () => stop("SIGINT"));
  process.once("SIGTERM", () => stop("SIGTERM"));
  // A failed spawn (firebase-tools missing) fires "error" and never "exit".
  child.once("error", (error) => {
    cleanup();
    console.error(`Couldn't start the Firebase emulators: ${error.message}`);
    process.exit(1);
  });
  child.once("exit", (code) => {
    cleanup();
    process.exit(code ?? 1);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run(process.argv[2], process.argv.slice(3));
}
