// Draws the face that stands for each avatar style in the picker
// (src/shared/buddy/faces/<style>.svg), so the picker can show every style
// without loading any style's data. Run it after changing a `face` in
// src/shared/buddy/styles.ts or upgrading DiceBear:
//   node scripts/build-buddy-faces.mjs
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { Avatar, Style } from "@dicebear/core";
import { BUDDY_STYLES, seedAt } from "../src/shared/buddy/styles.ts";

const require = createRequire(import.meta.url);
const out = new URL("../src/shared/buddy/faces/", import.meta.url);

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const { id, face } of BUDDY_STYLES) {
  const data = JSON.parse(readFileSync(require.resolve(`@dicebear/styles/${id}.json`), "utf8"));
  const svg = new Avatar(new Style(data), { seed: seedAt(id, face) }).toString();
  writeFileSync(new URL(`${id}.svg`, out), `${svg}\n`);
  console.log(`${id}.svg ${svg.length} bytes`);
}
