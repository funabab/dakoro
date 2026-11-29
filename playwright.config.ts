import { defineConfig } from "@playwright/test";

// End-to-end tests run locally in the installed Chrome (needed for Gemini Nano), not in CI.
// `pnpm test:e2e` starts the Auth and Firestore emulators around this run. The server
// is always a fresh one on its own port: Playwright never reuses a developer's
// `pnpm dev` on :3000, which would run with the real project's config.
const emulatorProject = process.env.GCLOUD_PROJECT ?? "demo-dakoro";

export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  // Eight workers on an eight-core machine starve the Vite dev server while
  // it transforms the first route chunks, so the first specs time out on
  // load (not on assertions). Four still runs the suite in parallel and
  // leaves the server enough CPU; the same specs pass serially.
  workers: 4,
  // These run locally, often beside another build or coding agent. Five
  // seconds is tight for a cold Vite transform plus a route chunk; the
  // assertions are unchanged, they just wait long enough on a loaded machine.
  expect: { timeout: 10_000 },
  use: {
    baseURL: "http://127.0.0.1:3400",
    channel: "chrome",
  },
  webServer: {
    command: "node scripts/e2e-server.mjs",
    url: "http://127.0.0.1:3400",
    reuseExistingServer: false,
    timeout: 120_000,
    // The app must use the same project id as the emulators, whatever the
    // developer's .env.local says, so fixtures can read what it wrote.
    env: { VITE_USE_EMULATORS: "true", VITE_FIREBASE_PROJECT_ID: emulatorProject },
  },
});
