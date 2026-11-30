// Fails when app code imports test-only code (TECH-STACK 11). Test doubles
// live under tests/support (`#test/...`) and may only be imported by test
// files; test libraries likewise. The build check
// (scripts/check-dist-test-code.mjs) proves nothing shipped; this one says
// which source line would have shipped it. Run by the pre-commit hook and CI.
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const root = "src";
const banned = [
  /from\s+["']#test\//,
  /import\(\s*["']#test\//,
  /from\s+["'][^"']*\/tests\//,
  /from\s+["']vitest["']/,
  /from\s+["']@testing-library\//,
  /from\s+["']@playwright\//,
];
const isTestFile = (path) => /\.(test|browser\.test)\.(ts|tsx)$/.test(path);

async function* walk(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else yield path;
  }
}

const found = [];
for await (const path of walk(root)) {
  if (!/\.(ts|tsx)$/.test(path) || isTestFile(path)) continue;
  const lines = (await readFile(path, "utf8")).split("\n");
  lines.forEach((line, index) => {
    if (banned.some((pattern) => pattern.test(line))) {
      found.push(`${path}:${index + 1}: ${line.trim()}`);
    }
  });
}

if (found.length > 0) {
  console.error(
    [
      "App code imports test-only code:",
      ...found.map((line) => `  - ${line}`),
      "Only *.test.* files may import from #test/ (tests/support) or a test library.",
    ].join("\n"),
  );
  process.exit(1);
}

console.log("No app code imports test-only code.");
