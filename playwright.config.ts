import { defineConfig } from "@playwright/test";

// End-to-end tests run locally in the installed Chrome (needed for Gemini Nano), not in CI.
// `pnpm test:e2e` starts the Auth and Firestore emulators around this run. The server
// is always a fresh one on its own port: Playwright never reuses a developer's
// `pnpm dev` on :3000, which would run with the real project's config.
export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  use: {
    baseURL: "http://127.0.0.1:3400",
    channel: "chrome",
  },
  webServer: {
    command: "node scripts/e2e-server.mjs",
    url: "http://127.0.0.1:3400",
    reuseExistingServer: false,
    timeout: 120_000,
    env: { VITE_USE_EMULATORS: "true" },
  },
});
