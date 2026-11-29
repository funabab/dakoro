import { defineConfig } from "@playwright/test";

// End-to-end tests run locally in the installed Chrome (needed for Gemini Nano), not in CI.
// `pnpm test:e2e` starts the Auth and Firestore emulators around this run, and the dev
// server connects to them, so a guest account never touches the real project.
export default defineConfig({
  testDir: "./tests/e2e",
  use: {
    baseURL: "http://localhost:3000",
    channel: "chrome",
  },
  webServer: {
    command: "pnpm dev",
    url: "http://localhost:3000",
    reuseExistingServer: true,
    env: { VITE_USE_EMULATORS: "true" },
  },
});
