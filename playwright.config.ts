import { defineConfig } from "@playwright/test";

// End-to-end tests run in the installed Chrome locally (needed for Gemini
// Nano) and in the Chrome that ships with the ubuntu-latest runner in CI. The
// specs use the deterministic fakes, so neither needs Nano or screen capture.
// `pnpm test:e2e` starts the Auth and Firestore emulators around the run. The
// server is always a fresh one on its own port: Playwright never reuses a
// developer's `pnpm dev` on :3000, which would run with the real project's
// config. `DAKORO_EMULATOR_PORT_OFFSET` shifts both the emulators and this
// server, so two worktrees can run the suite at once.
const emulatorProject = process.env.GCLOUD_PROJECT ?? "demo-dakoro";
const ci = process.env.CI === "true" || process.env.CI === "1";
const serverPort = Number(process.env.DAKORO_E2E_PORT ?? 3400);
const serverUrl = `http://127.0.0.1:${serverPort}`;
const authEmulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? "127.0.0.1:9099";
const firestoreEmulatorHost = process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080";

export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  // Each test opens its own browser context and guest account, so tests in
  // one file can share the workers. This also balances the CI shards by test
  // instead of by file; otherwise a shard holding three big files runs with
  // three workers and takes far longer than the rest.
  fullyParallel: true,
  // Eight workers on an eight-core machine starve the Vite dev server while
  // it transforms the first route chunks, so the first specs time out on
  // load (not on assertions). Four still runs the suite in parallel and
  // leaves the server enough CPU; the same specs pass serially. CI serves a
  // static build, where the four vCPUs have no transform work to share.
  workers: 4,
  // These run locally, often beside another build or coding agent, and
  // `pnpm build` just before them leaves Vite's dev cache cold. The first
  // page of a run can need far more than ten seconds to transform, so wait
  // longer; the assertions themselves are unchanged.
  timeout: 60_000,
  expect: { timeout: 30_000 },
  // CI retries a failure once: the landing visual specs depend on layout and
  // timing and are the flakiest part of the suite. A retry that passes is
  // reported in the job summary (tests/e2e/flaky-reporter.ts) and never
  // hides a real failure: two failed attempts still fail the job.
  retries: ci ? 1 : 0,
  reporter: ci ? [["list"], ["./tests/e2e/flaky-reporter.ts"]] : [["list"]],
  // A hung run must still print a report and fail before the job's limit.
  globalTimeout: 15 * 60_000,
  use: {
    baseURL: serverUrl,
    channel: "chrome",
    trace: "on-first-retry",
  },
  webServer: {
    command: "node scripts/e2e-server.mjs",
    url: serverUrl,
    reuseExistingServer: false,
    timeout: 120_000,
    // The app must use the same project id as the emulators, whatever the
    // developer's .env.local says, so fixtures can read what it wrote. Its
    // emulator hosts follow the ports `firebase emulators:exec` exported.
    env: {
      VITE_USE_EMULATORS: "true",
      VITE_FIREBASE_PROJECT_ID: emulatorProject,
      VITE_AUTH_EMULATOR_HOST: authEmulatorHost,
      VITE_FIRESTORE_EMULATOR_HOST: firestoreEmulatorHost,
      DAKORO_E2E_PORT: String(serverPort),
    },
  },
});
