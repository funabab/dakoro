#!/usr/bin/env node
/**
 * Build the web-optimised Eri pose set from the owner-approved source PNGs.
 *
 * The source PNGs (1024px, transparent) are not stored in the repository.
 * This script reads `<id>.png` for each pose from the directory given with
 * --src and writes `<id>-<width>w.avif` and `<id>-<width>w.webp` to
 * `src/assets/eri/`, plus the file list the manifest test checks.
 *
 * Usage (from the repository root):
 *   node scripts/build-eri-art.mjs --src <path-to-eri-art-dir>
 *
 * Requires `ffmpeg`, `cwebp` and `avifenc` on PATH, like
 * `scripts/build-landing-art.mjs`. The build never runs this script; its
 * outputs are committed.
 *
 * Every pose is scaled as a whole square canvas and never trimmed: the
 * heads are framed for a circular crop and the two walk frames share one
 * baseline, so cropping any of them would break what they were drawn for.
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const POSES = [
  "eri-head-calm",
  "eri-head-curious",
  "eri-head-thinking",
  "eri-head-talking",
  "eri-head-cheer",
  "eri-head-oops",
  "eri-walk-a",
  "eri-walk-b",
  "eri-perch",
  "eri-oops",
  "eri-wave",
  "eri-think",
  "eri-cheer",
  "eri-sleep",
  "eri-point",
  "eri-sad",
  "eri-lost",
];
/** Eri is drawn at 44 to 152 CSS pixels, so 512 covers the largest at 2x. */
const WIDTHS = [256, 512];
const OUT = "src/assets/eri";
const FILES_OUT = "src/shared/eri-art-files.generated.json";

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

function main() {
  const flag = process.argv.indexOf("--src");
  const src = flag === -1 ? undefined : process.argv[flag + 1];
  if (!src || !existsSync(src)) {
    console.error("Usage: node scripts/build-eri-art.mjs --src <path-to-eri-art-dir>");
    process.exit(1);
  }
  mkdirSync(OUT, { recursive: true });
  const scratch = mkdtempSync(join(tmpdir(), "eri-art-"));
  const files = [];
  try {
    for (const id of POSES) {
      const source = join(src, `${id}.png`);
      if (!existsSync(source)) throw new Error(`Missing source PNG: ${source}`);
      for (const width of WIDTHS) {
        const scaled = join(scratch, `${id}-${width}w.png`);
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
        const avif = join(OUT, `${id}-${width}w.avif`);
        const webp = join(OUT, `${id}-${width}w.webp`);
        // 4:4:4 keeps the plum outline crisp against the apricot tummy.
        run("avifenc", ["-q", "60", "--qalpha", "80", "-s", "4", "--yuv", "444", scaled, avif]);
        // Same WebP settings as the landing stickers.
        run("cwebp", ["-quiet", "-m", "6", "-q", "85", "-metadata", "none", scaled, "-o", webp]);
        for (const path of [avif, webp]) {
          files.push({
            file: path.slice(OUT.length + 1),
            ...probeSize(path),
            bytes: readFileSync(path).length,
          });
        }
      }
    }
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
  files.sort((a, b) => (a.file < b.file ? -1 : 1));
  writeFileSync(FILES_OUT, `${JSON.stringify(files, null, 2)}\n`);
  const total = files.reduce((sum, file) => sum + file.bytes, 0);
  console.log(`Built ${files.length} images (${(total / 1024).toFixed(0)} KB total).`);
}

main();
