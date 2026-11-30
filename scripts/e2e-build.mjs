// Builds the app the end-to-end specs run against in CI: the ordinary
// production build, pointed at the Firebase emulators and with the e2e
// developer settings (scripts/e2e-env.mjs). It is the real app: there is no
// test switch to turn on, and scripts/check-dist-test-code.mjs runs on this
// build too.
import { spawnSync } from "node:child_process";
import { e2eDeveloperSettings } from "./e2e-env.ts";

const result = spawnSync("pnpm", ["exec", "vite", "build"], {
  stdio: "inherit",
  env: {
    ...process.env,
    ...e2eDeveloperSettings,
    VITE_USE_EMULATORS: "true",
    VITE_FIREBASE_PROJECT_ID: process.env.GCLOUD_PROJECT ?? "demo-dakoro",
  },
});
process.exit(result.status ?? 1);
