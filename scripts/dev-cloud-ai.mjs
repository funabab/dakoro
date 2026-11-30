// Starts the local stand-in for the cloud model (TECH-STACK 7.5): an
// `opencode serve` on this machine that a dev server started with
// VITE_CLOUD_AI=opencode sends its cloud calls to, instead of spending the
// Firebase project's quota. Local development only; no build can use it.
//
//   pnpm dev:cloud-ai            # for `pnpm dev` on port 3000
//   pnpm dev:cloud-ai 3400       # for a dev server on another port
//
// The server listens on the loopback address only and answers only the dev
// server's origin. Its password is fixed and public on purpose: it keeps
// other pages in the browser from calling it, nothing more.
import { spawn } from "node:child_process";

const devPort = process.argv[2] ?? "3000";
const port = process.env.DAKORO_OPENCODE_PORT ?? "4096";
const password = process.env.OPENCODE_SERVER_PASSWORD ?? "dakoro-local";

const child = spawn(
  "opencode",
  [
    "serve",
    "--hostname",
    "127.0.0.1",
    "--port",
    port,
    "--cors",
    `http://localhost:${devPort}`,
    "--cors",
    `http://127.0.0.1:${devPort}`,
  ],
  { stdio: "inherit", env: { ...process.env, OPENCODE_SERVER_PASSWORD: password } },
);
child.on("error", (error) => {
  console.error(
    `Could not start opencode (${error.message}). Install it from https://opencode.ai.`,
  );
  process.exit(1);
});
child.on("exit", (code) => process.exit(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
