import { defineConfig } from "@playwright/test";

// Runs the e2e suite against an already-running dev server (no webServer
// block, so it never fights Vite's one-dev-process-per-project lock).
// E2E_BASE_URL lets it target any server — :3100 by default, or e.g.
// http://localhost:3300 while the owner's dev server is up.
export default defineConfig({
  testDir: "./tests/e2e",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3100",
    channel: "chrome",
  },
});
