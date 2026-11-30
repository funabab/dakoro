// Fails a build that contains test-only code. The app has no fake paths and
// no test switches (TECH-STACK 11): unit tests keep their doubles under
// tests/support, and the end-to-end specs stand in for the browser's own
// APIs with Playwright init scripts under tests/e2e/support. Nothing from
// either may reach the build, so this scans the output for the names only
// test code uses. Run after `pnpm build` (CI: lint, e2e and deploy).
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const root = process.argv[2] ?? "dist/client";
const markers = [
  // Test doubles (tests/support) and the seams only tests call.
  "createFake",
  "ForTests",
  "#test/",
  "tests/support",
  "tests/e2e",
  // The browser stand-ins the e2e specs install (tests/e2e/support).
  "__dakoroTest",
  // Test libraries.
  "@testing-library",
  "vitest",
  "playwright",
  // The local stand-in for the cloud model (src/lib/cloud-ai/opencode.dev.ts,
  // TECH-STACK 7.5). It is for a dev server only: a build must drop it, so
  // neither its name nor its endpoint may appear in the output.
  "opencode",
  "OpenCode",
  "experimental/generate",
  "dakoro-local",
  // The switches and bridges an earlier build had; they must never come back.
  "__E2E_FAKES__",
  "__sessionFake",
  "__fakeDownload",
  "fakeSession",
  "fakeChecks",
  "fakeAwards",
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
let scanned = 0;
for await (const path of walk(root)) {
  if (!textExtensions.has(path.slice(path.lastIndexOf(".")))) continue;
  scanned += 1;
  const content = await readFile(path, "utf8");
  for (const marker of markers) {
    if (content.includes(marker)) found.push(`${path}: ${marker}`);
  }
}

if (scanned === 0) {
  console.error(`No build output to check in ${root}. Run \`pnpm build\` first.`);
  process.exit(1);
}

if (found.length > 0) {
  console.error(
    [
      `The build in ${root} contains test-only code:`,
      ...found.map((line) => `  - ${line}`),
      "App code must never import a test double, a test library or a test",
      "switch. Keep them under tests/ and in *.test.* files (TECH-STACK 11).",
    ].join("\n"),
  );
  process.exit(1);
}

console.log(`No test-only code in ${root} (${scanned} files checked).`);
