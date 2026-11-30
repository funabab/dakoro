#!/usr/bin/env node
/**
 * Build the web-optimised achievement badge set from the owner-approved
 * source PNGs.
 *
 * The sources (512px, transparent) are not stored in the repository: 76
 * composed badges named `<award-id>-<tier>.png` (tier `one-off`, `bronze`,
 * `silver`, `gold` or `diamond`) and 28 centre icons in `icons/`. This script
 * reads them from the directory given with --src and writes
 * `<award-id>-<tier>-<width>w.avif` and `.webp` to `src/assets/badges/`,
 * `icons/<award-id>-<width>w.*` below it, plus the file list the manifest
 * test checks.
 *
 * Usage (from the repository root):
 *   node scripts/build-badge-art.mjs --src <path-to-badge-art-dir>
 *
 * Requires `ffmpeg`, `ffprobe`, `avifenc` and `cwebp` on PATH, like
 * `scripts/build-eri-art.mjs`. The build never runs this script; its outputs
 * are committed. Badges are shown at 40 to 128 CSS pixels, so 256 covers the
 * largest at 2x; icons are shown at 24 to 40, so 128 is enough.
 */

import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BADGE_WIDTHS = [128, 256];
const ICON_WIDTHS = [64, 128];
const OUT = "src/assets/badges";
const FILES_OUT = "src/features/awards/badge-art-files.generated.json";

const BADGE_IDS = [
  "first-anchor",
  "meet-buddy",
  "game-plan",
  "screen-time",
  "off-the-grid",
  "creature-of-habit",
  "safe-harbour",
  "try-them-all",
  "anchored",
  "deep-water",
  "buddy-noticed",
  "double-shift",
  "on-a-roll",
  "show-up",
  "weekend-warrior",
  "right-on-time",
  "never-miss",
  "routine-builder",
  "locked-in",
  "unbroken",
  "back-on-track",
  "second-wind",
  "hands-on",
  "early-bird",
  "night-owl",
  "long-haul",
  "marathon",
  "badge-collector",
];
const ONE_OFF = new Set([
  "first-anchor",
  "meet-buddy",
  "game-plan",
  "screen-time",
  "off-the-grid",
  "creature-of-habit",
  "safe-harbour",
  "try-them-all",
  "early-bird",
  "night-owl",
  "long-haul",
  "marathon",
]);
const TIERS = ["bronze", "silver", "gold", "diamond"];

function run(cmd, args) {
  return execFileSync(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
}

function probeSize(path) {
  const out = run("ffprobe", [
    "-v",
    "error",
    "-select_streams",
    "v:0",
    "-show_entries",
    "stream=width,height",
    "-of",
    "csv=p=0",
    path,
  ])
    .toString()
    .trim()
    .split(",");
  return { width: Number(out[0]), height: Number(out[1]) };
}

function encode(source, widths, scratch, folder, name) {
  const files = [];
  for (const width of widths) {
    const scaled = join(scratch, `${name}-${width}w.png`);
    run("ffmpeg", [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-i",
      source,
      "-vf",
      `scale=${width}:-2:flags=lanczos`,
      scaled,
    ]);
    const stem = folder ? `${folder}/${name}-${width}w` : `${name}-${width}w`;
    const avif = join(OUT, `${stem}.avif`);
    const webp = join(OUT, `${stem}.webp`);
    // 4:4:4 keeps the plum outline and the flat fills crisp.
    run("avifenc", ["-q", "62", "--qalpha", "90", "-s", "4", "--yuv", "444", scaled, avif]);
    run("cwebp", [
      "-quiet",
      "-m",
      "6",
      "-q",
      "88",
      "-alpha_q",
      "90",
      "-metadata",
      "none",
      scaled,
      "-o",
      webp,
    ]);
    for (const path of [avif, webp]) {
      files.push({
        file: path.slice(OUT.length + 1),
        ...probeSize(path),
        bytes: readFileSync(path).length,
      });
    }
  }
  return files;
}

function main() {
  const flag = process.argv.indexOf("--src");
  const src = flag === -1 ? undefined : process.argv[flag + 1];
  if (!src || !existsSync(src)) {
    console.error("Usage: node scripts/build-badge-art.mjs --src <path-to-badge-art-dir>");
    process.exit(1);
  }

  const expected = [];
  for (const id of BADGE_IDS) {
    if (ONE_OFF.has(id)) expected.push(`${id}-one-off`);
    else for (const tier of TIERS) expected.push(`${id}-${tier}`);
  }
  const present = readdirSync(src)
    .map((file) => /^([a-z-]+-(?:one-off|bronze|silver|gold|diamond))\.png$/.exec(file)?.[1])
    .filter((name) => name !== undefined);
  const missing = expected.filter((name) => !present.includes(name));
  const extra = present.filter((name) => !expected.includes(name));
  if (missing.length > 0) throw new Error(`Missing badge PNGs: ${missing.join(", ")}`);
  if (extra.length > 0) throw new Error(`Unexpected badge PNGs: ${extra.join(", ")}`);
  const icons = readdirSync(join(src, "icons"))
    .filter((file) => file.endsWith(".png"))
    .map((file) => file.slice(0, -4));
  if (icons.length !== BADGE_IDS.length || icons.some((id) => !BADGE_IDS.includes(id))) {
    throw new Error(`Expected ${BADGE_IDS.length} named icon PNGs, found ${icons.length}.`);
  }

  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(join(OUT, "icons"), { recursive: true });
  const scratch = mkdtempSync(join(tmpdir(), "badge-art-"));
  const files = [];
  try {
    for (const name of expected) {
      files.push(...encode(join(src, `${name}.png`), BADGE_WIDTHS, scratch, "", name));
    }
    for (const id of BADGE_IDS) {
      files.push(...encode(join(src, "icons", `${id}.png`), ICON_WIDTHS, scratch, "icons", id));
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
  files.sort((a, b) => (a.file < b.file ? -1 : 1));
  writeFileSync(FILES_OUT, `${JSON.stringify(files, null, 2)}\n`);
  const total = files.reduce((sum, file) => sum + file.bytes, 0);
  console.log(
    `Built ${files.length} images for ${expected.length} badges and ${icons.length} icons (${(total / 1024).toFixed(0)} KB total).`,
  );
}

main();
