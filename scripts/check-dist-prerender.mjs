// Fails a production build that is missing a prerendered page. TanStack
// Start's prerender logs an error and skips the page when a request fails, so
// the build can exit 0 with the page absent; lint and deploy therefore check
// the output instead of trusting the exit code. The routes and the shell path
// come from src/config/prerender.ts, which also drives the build, so a page
// cannot be added to one and forgotten in the other. Run after `pnpm build`
// (CI: lint and deploy).
import { stat } from "node:fs/promises";
import { join } from "node:path";
import { prerenderedPages, spaMaskPath, spaShellPath } from "../src/config/prerender.ts";

const root = process.argv[2] ?? "dist/client";
const expected = [
  ...prerenderedPages.map((route) => ({
    route,
    file: route === "/" ? "index.html" : join(route.slice(1), "index.html"),
  })),
  // SPA mode prerenders the mask path into the shell file; the mask path
  // itself has no file of its own.
  { route: spaMaskPath, file: `${spaShellPath.slice(1)}.html` },
];

const missing = [];
for (const { route, file } of expected) {
  try {
    const info = await stat(join(root, file));
    if (!info.isFile() || info.size === 0) missing.push(`${file} (${route}) is empty`);
  } catch {
    missing.push(`${file} (${route}) does not exist`);
  }
}

if (missing.length > 0) {
  console.error(
    [
      `The build in ${root} is missing prerendered pages:`,
      ...missing.map((line) => `  - ${line}`),
      "A partial prerender must never reach Hosting (TECH-STACK 3). Fix the",
      "build and rerun it; do not deploy this output.",
    ].join("\n"),
  );
  process.exit(1);
}

console.log(`All ${expected.length} prerendered pages are in ${root}.`);
