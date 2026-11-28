#!/usr/bin/env node
/**
 * Build the web-optimised landing art from the owner-approved source PNGs.
 *
 * The source PNGs are NOT committed (too large); they live in the owner's
 * copy. This script reads them from a directory given with --src, so anyone
 * with the originals can regenerate every committed file byte-for-byte
 * (up to encoder-version differences).
 *
 * Usage (from the repository root):
 *   node scripts/build-landing-art.mjs --src <path-to-owner-art-dir>
 *     [--out src/assets/landing]
 *     [--placeholders src/landing/placeholders.generated.ts]
 *     [--report <path-to-sizes-json>]
 *
 * Requires the CLI tools ffmpeg (scaling, probing), cwebp (WebP) and
 * avifenc (AVIF) on PATH. The build never runs this script; its outputs
 * are committed, so the tools are only needed to regenerate the art.
 *
 * What it does per group (see TECH-STACK 15 for why these formats/sizes):
 * - hero (5 scenes) + CTA band: AVIF + WebP at 640/1024/1600/2400w,
 *   skipping widths above the source width.
 * - section paintings (4): AVIF + WebP at 480/800/1200w.
 * - companion stickers (5, transparent): WebP with alpha at 256/512w.
 * - marquee icons (20, transparent): WebP with alpha at 96/192w.
 * - placeholders: 20px-wide WebP data URIs for the hero and section
 *   paintings (CTA included), written to the --placeholders module.
 *
 * Quality was chosen so the painterly grain survives without visible
 * banding (checked on crops of the most detailed scene and the smoothest
 * sky): AVIF q50 (10-bit, 4:2:0), WebP q80 for scenes, WebP q85 for
 * stickers/icons. See the PR that introduced the art for the size table.
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const GROUPS = [
  {
    dir: "hero",
    widths: [640, 1024, 1600, 2400],
    formats: ["avif", "webp"],
    files: [
      "hero-1-desk-night",
      "hero-2-cooking",
      "hero-3-homework",
      "hero-4-stretch",
      "hero-5-cheer",
    ],
  },
  {
    dir: "sections",
    widths: [640, 1024, 1600, 2400],
    formats: ["avif", "webp"],
    files: ["cta-dusk"],
  },
  {
    dir: "sections",
    widths: [480, 800, 1200],
    formats: ["avif", "webp"],
    files: ["step-1-say", "step-2-work", "step-3-done", "privacy"],
  },
  {
    dir: "stickers",
    widths: [256, 512],
    formats: ["webp"],
    files: [
      "companion-wave",
      "companion-think",
      "companion-sleep",
      "companion-cheer",
      "companion-point",
    ],
  },
  {
    dir: "icons",
    widths: [96, 192],
    formats: ["webp"],
    files: [
      "icon-thesis",
      "icon-email",
      "icon-bill",
      "icon-bug",
      "icon-letter",
      "icon-video",
      "icon-taxes",
      "icon-review",
      "icon-plan",
      "icon-moodboard",
      "icon-exam",
      "icon-cook",
      "icon-car",
      "icon-laundry",
      "icon-guitar",
      "icon-garage",
      "icon-homework",
      "icon-plants",
      "icon-sketch",
      "icon-reading",
    ],
  },
];

/** Scene paintings that get a tiny blurred placeholder (hero + sections). */
const PLACEHOLDER_WIDTH = 20;

function usage() {
  return [
    "Usage: node scripts/build-landing-art.mjs --src <art-dir> [options]",
    "  --src <dir>           Directory with the 35 owner-approved source PNGs (required)",
    "  --out <dir>           Output directory (default: src/assets/landing)",
    "  --placeholders <file> Generated placeholders module (default: src/landing/placeholders.generated.ts)",
    "  --report <file>       Write a JSON size report (for the PR asset table)",
  ].join("\n");
}

function parseArgs(argv) {
  const args = { out: "src/assets/landing", placeholders: "src/landing/placeholders.generated.ts" };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const value = argv[i + 1];
    if (
      (flag === "--src" || flag === "--out" || flag === "--placeholders" || flag === "--report") &&
      value
    ) {
      args[flag.slice(2)] = value;
      i += 1;
    } else {
      console.error(`Unknown argument: ${flag}\n${usage()}`);
      process.exit(1);
    }
  }
  if (!args.src) {
    console.error(`Missing --src.\n${usage()}`);
    process.exit(1);
  }
  return args;
}

function run(cmd, cmdArgs) {
  try {
    return execFileSync(cmd, cmdArgs, { stdio: ["ignore", "pipe", "pipe"] });
  } catch (error) {
    const detail = error.stderr?.toString().trim() || error.message;
    console.error(`Failed: ${cmd} ${cmdArgs.join(" ")}\n${detail}`);
    process.exit(1);
  }
}

function probeSize(path) {
  const out = run("ffprobe", [
    "-hide_banner",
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
  for (const tool of ["ffmpeg", "ffprobe", "cwebp", "avifenc"]) {
    run("sh", ["-c", `command -v ${tool}`]);
  }
  const args = parseArgs(process.argv.slice(2));
  if (!existsSync(args.src)) {
    console.error(`Source directory not found: ${args.src}`);
    process.exit(1);
  }

  const report = { outputs: [], skipped: [], placeholders: [] };
  const placeholderUris = {};

  for (const group of GROUPS) {
    mkdirSync(join(args.out, group.dir), { recursive: true });
    for (const id of group.files) {
      const src = join(args.src, `${id}.png`);
      if (!existsSync(src)) {
        console.error(`Missing source PNG: ${src}`);
        process.exit(1);
      }
      const source = probeSize(src);
      for (const width of group.widths) {
        if (width > source.width) {
          report.skipped.push({ id, width, reason: `wider than source (${source.width}px)` });
          continue;
        }
        const scaled = join(args.out, group.dir, `.${id}-${width}w.tmp.png`);
        run("ffmpeg", [
          "-hide_banner",
          "-loglevel",
          "error",
          "-y",
          "-i",
          src,
          "-vf",
          `scale=${width}:-2:flags=lanczos`,
          scaled,
        ]);
        for (const format of group.formats) {
          const dest = join(args.out, group.dir, `${id}-${width}w.${format}`);
          if (format === "avif") {
            run("avifenc", ["-q", "50", "-s", "6", "--yuv", "420", "-d", "10", scaled, dest]);
          } else {
            const quality = group.dir === "icons" || group.dir === "stickers" ? "85" : "80";
            run("cwebp", [
              "-quiet",
              "-m",
              "6",
              "-q",
              quality,
              "-metadata",
              "none",
              scaled,
              "-o",
              dest,
            ]);
          }
          const size = probeSize(dest);
          const bytes = readFileSync(dest).length;
          report.outputs.push({
            id,
            file: `${group.dir}/${id}-${width}w.${format}`,
            ...size,
            bytes,
          });
        }
        run("rm", [scaled]);
      }

      if (group.dir === "hero" || group.dir === "sections") {
        const tiny = join(args.out, `.${id}-placeholder.tmp.png`);
        const tinyWebp = join(args.out, `.${id}-placeholder.tmp.webp`);
        run("ffmpeg", [
          "-hide_banner",
          "-loglevel",
          "error",
          "-y",
          "-i",
          src,
          "-vf",
          `scale=${PLACEHOLDER_WIDTH}:-2:flags=lanczos`,
          tiny,
        ]);
        run("cwebp", ["-quiet", "-m", "6", "-q", "20", "-metadata", "none", tiny, "-o", tinyWebp]);
        const base64 = readFileSync(tinyWebp).toString("base64");
        placeholderUris[id] = `data:image/webp;base64,${base64}`;
        report.placeholders.push({ id, bytes: base64.length });
        run("rm", [tiny, tinyWebp]);
      }
    }
  }

  mkdirSync(dirname(args.placeholders), { recursive: true });
  // Biome formats object keys with `quoteProperties: "asNeeded"`, so only
  // quote keys that are not valid identifiers (e.g. "hero-1-desk-night").
  const jsKey = (id) => (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(id) ? id : JSON.stringify(id));
  const entries = Object.entries(placeholderUris)
    .map(([id, uri]) => `  ${jsKey(id)}:\n    ${JSON.stringify(uri)},`)
    .join("\n");
  writeFileSync(
    args.placeholders,
    [
      "// GENERATED by `node scripts/build-landing-art.mjs --src <art-dir>` — do not edit by hand.",
      "// Tiny blurred placeholders (20px-wide WebP data URIs) for the hero and",
      "// section paintings, so the landing page can paint something before the",
      "// full image loads.",
      "const PLACEHOLDERS: Record<string, string> = {",
      entries,
      "};",
      "",
      "/** The blurred placeholder for a hero or section painting, if it has one. */",
      "export function landingPlaceholder(id: string): string | undefined {",
      "  return PLACEHOLDERS[id];",
      "}",
      "",
    ].join("\n"),
  );

  if (args.report) {
    writeFileSync(args.report, `${JSON.stringify(report, null, 2)}\n`);
  }

  const files = report.outputs.length;
  const bytes = report.outputs.reduce((sum, output) => sum + output.bytes, 0);
  console.log(
    `Built ${files} images (${(bytes / 1024).toFixed(0)} KB total), ` +
      `${report.skipped.length} widths skipped, ` +
      `${report.placeholders.length} placeholders.`,
  );
  for (const skipped of report.skipped) {
    console.log(`  skipped ${skipped.id} at ${skipped.width}w (${skipped.reason})`);
  }
}

main();
