// Fails if any source file uses the PREFER_ON_DEVICE inference mode
// (TECH-STACK 7.1): it can silently send a screenshot to the cloud model.
// PREFER_IN_CLOUD is allowed (owner, 2026-11-30): the end judge uses it, and
// its prompt is a text log, so there is no screenshot to send.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const roots = ["src", "tests"];
const banned = /PREFER_ON_DEVICE|prefer_on_device/;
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
    `Banned inference mode found. An on-device call uses ONLY_ON_DEVICE:\n${found.join("\n")}`,
  );
  process.exit(1);
}
console.log("Inference modes OK: no PREFER_ON_DEVICE.");
