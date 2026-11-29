// Starts the dev server for the e2e specs and refuses to start unless the
// Firebase emulators are configured. `pnpm test:e2e` runs this under
// `firebase emulators:exec`, which sets both emulator host variables; a bare
// `playwright test` from a normal shell therefore fails here rather than
// signing guests in against the real project.
import { createServer } from "vite";

const problems = [];
if (process.env.VITE_USE_EMULATORS !== "true") {
  problems.push("VITE_USE_EMULATORS is not true");
}
if (!process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  problems.push("FIREBASE_AUTH_EMULATOR_HOST is missing");
}
if (!process.env.FIRESTORE_EMULATOR_HOST) {
  problems.push("FIRESTORE_EMULATOR_HOST is missing");
}
if (
  !process.env.VITE_FIREBASE_PROJECT_ID ||
  process.env.VITE_FIREBASE_PROJECT_ID !== process.env.GCLOUD_PROJECT
) {
  problems.push("VITE_FIREBASE_PROJECT_ID does not match the emulator project");
}

if (problems.length > 0) {
  console.error(
    [
      `Refusing to start the e2e dev server: ${problems.join("; ")}.`,
      "Run `pnpm test:e2e`, which starts the Auth and Firestore emulators",
      "around Playwright and points this server at them.",
    ].join("\n"),
  );
  process.exit(1);
}

// Its own port, never the developer's :3000, shifted with the emulators when
// this worktree sets an offset. Playwright sets reuseExistingServer: false, so
// nothing older can be reused either.
const port = Number(process.env.DAKORO_E2E_PORT ?? 3400);
const server = await createServer({
  server: { host: "127.0.0.1", port, strictPort: true },
});
await server.listen();
server.printUrls();
