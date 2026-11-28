import { defineConfig } from "@playwright/test";

// End-to-end tests run locally in the installed Chrome (needed for Gemini Nano), not in CI.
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
  },
});
