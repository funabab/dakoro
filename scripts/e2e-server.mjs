// Starts the server the e2e specs run against and refuses to start unless the
// Firebase emulators are configured. `pnpm test:e2e` runs this under
// `firebase emulators:exec`, which sets both emulator host variables; a bare
// `playwright test` from a normal shell therefore fails here rather than
// signing guests in against the real project.
//
// E2E_SERVE=build (CI) serves `pnpm build` output with the static server
// instead of the Vite dev server: no per-shard transform of route chunks, so
// the first page of a shard is as fast as the rest. Locally the dev server is
// the default, so a run needs no build.
import { existsSync } from "node:fs";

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
if (process.env.E2E_SERVE === "build" && !existsSync("dist/client/_shell.html")) {
  problems.push("E2E_SERVE=build needs a build in dist/client (run pnpm build)");
}

if (problems.length > 0) {
  console.error(
    [
      `Refusing to start the e2e server: ${problems.join("; ")}.`,
      "Run `pnpm test:e2e`, which starts the Auth and Firestore emulators",
      "around Playwright and points this server at them.",
    ].join("\n"),
  );
  process.exit(1);
}

const host = "127.0.0.1";
// Its own port, never the developer's :3000; a worktree with shifted
// emulators moves it too (TECH-STACK 11). Playwright sets
// reuseExistingServer: false, so nothing older can be reused either.
const port = Number(process.env.DAKORO_E2E_PORT ?? 3400);

if (process.env.E2E_SERVE === "build") {
  const { startE2eStaticServer } = await import("./e2e-static-server.mjs");
  const server = await startE2eStaticServer({ host, port });
  console.log(`Serving the e2e build at http://${host}:${port}`);
  server.server.on("close", () => process.exit(0));
} else {
  const { createServer } = await import("vite");
  const server = await createServer({
    // Its own port, never the developer's :3000. Playwright sets
    // reuseExistingServer: false, so nothing older can be reused either.
    server: { host, port, strictPort: true },
  });
  await server.listen();
  server.printUrls();
}
