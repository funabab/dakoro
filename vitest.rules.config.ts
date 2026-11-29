import { defineConfig } from "vitest/config";

// Firestore security-rules tests. Run through `pnpm test:rules`, which starts the emulator.
// The emulator has one database per project, and each file clears it between tests, so
// files must not run in parallel or one file's clear would wipe another's records.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    include: ["tests/rules/**/*.test.ts"],
    fileParallelism: false,
  },
});
