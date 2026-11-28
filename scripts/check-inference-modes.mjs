// Fails if any source file uses a PREFER_* inference mode (TECH-STACK 7.1).
// PREFER_ON_DEVICE can silently send a screenshot to the cloud model.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const roots = ["src", "tests"];
const banned = /PREFER_ON_DEVICE|PREFER_IN_CLOUD|prefer_on_device|prefer_in_cloud/;
const found = [];

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.(ts|tsx|js|jsx|mjs)$/.test(name)) {
      readFileSync(path, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (banned.test(line)) found.push(`${path}:${i + 1}: ${line.trim()}`);
        });
    }
  }
}

for (const root of roots) walk(root);

if (found.length) {
  console.error(
    `Banned inference mode found. Use ONLY_ON_DEVICE or ONLY_IN_CLOUD:\n${found.join("\n")}`,
  );
  process.exit(1);
}
console.log("Inference modes OK: no PREFER_* modes.");
