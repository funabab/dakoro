// Fails a production build that still contains an e2e fake. The fakes live
// behind the compile-time `__E2E_FAKES__` constant (vite.config.ts), so a
// production build should have tree-shaken every path and its strings; this
// scan catches a regression that lets one back in. Run after `pnpm build`
// (CI: lint and deploy).
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const root = process.argv[2] ?? "dist/client";
const markers = [
  "__sessionFake",
  "__fakeDownload",
  "fakeSession",
  "fakeChecks",
  "fakeAwards",
  "createFake",
];
// Only text output can carry a marker; binary assets are skipped.
const textExtensions = new Set([
  ".html",
  ".js",
  ".mjs",
  ".css",
  ".json",
  ".txt",
  ".webmanifest",
  ".map",
]);

async function* walk(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else yield path;
  }
}

const found = [];
for await (const path of walk(root)) {
  if (!textExtensions.has(path.slice(path.lastIndexOf(".")))) continue;
  const content = await readFile(path, "utf8");
  for (const marker of markers) {
    if (content.includes(marker)) found.push(`${path}: ${marker}`);
  }
}

if (found.length > 0) {
  console.error(
    [
      `The production build in ${root} contains e2e fake markers:`,
      ...found.map((line) => `  - ${line}`),
      "Keep every fake path behind __E2E_FAKES__ (vite.config.ts).",
    ].join("\n"),
  );
  process.exit(1);
}

console.log(`No e2e fake markers in ${root}.`);
