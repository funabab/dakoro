#!/usr/bin/env node
/**
 * Build the web-optimised landing art from the owner-approved source PNGs.
 *
 * The source PNGs are not stored in the repository. This script reads them
 * from a directory given with --src; images are regenerated from the best
 * available reference when needed. `scripts/landing-art-sources.sha256`
 * lists the checksums of the approved originals, and the script warns when
 * a source no longer matches.
 *
 * Usage (from the repository root):
 *   node scripts/build-landing-art.mjs --src <path-to-art-dir>
 *     [--out src/assets/landing]
 *     [--placeholders src/features/landing/art/placeholders.generated.ts]
 *     [--files-out src/features/landing/art/art-files.generated.json]
 *     [--report <path-to-sizes-json>]
 *
 * Requires `ffmpeg` (scaling, probing), `cwebp` (WebP) and `avifenc`
 * (AVIF) on PATH. The build never runs this script; its outputs are
 * committed, so the tools are only needed to regenerate the art.
 *
 * What it does per group (see TECH-STACK 15 for why these formats/sizes):
 * - hero (5 scenes): AVIF + WebP at 640/1024/1600/2400w, skipping widths
 *   above the source width.
 * - CTA band: AVIF + WebP at 640/1024/1600/1913w (1913 is the source
 *   width, per the spec).
 * - section paintings (4): AVIF + WebP at 480/800/1200w.
 * - Eri stickers (5, transparent): WebP with alpha at 256/512w.
 * - marquee icons (20, transparent): WebP with alpha at 96/192w.
 * - placeholders: 20px-wide WebP data URIs for the hero and section
 *   paintings (CTA included), written to the --placeholders module.
 * - file list: every produced image with its probed dimensions and byte
 *   size, written to the --files-out JSON for the manifest test to check.
 *
 * Quality is per group, tuned so the painterly grain survives without
 * visible banding while the largest files stay within the size targets
 * (hero 1600w AVIF <= ~180 KB, section 800w AVIF <= ~90 KB, icon 96w <=
 * ~8 KB). Smooth-gradient art (the CTA dusk sky, hero skies) gets a
 * higher AVIF quality and 4:4:4 chroma; dense-grain scenes stay lower.
 * WebP is q80 for scenes and q85 for stickers/icons throughout.
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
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
import { dirname, join } from "node:path";

/** AVIF quality for scenes without an override: painterly grain at low sizes. */
const AVIF_DEFAULT = { q: "50", yuv: "420" };

const GROUPS = [
  {
    dir: "hero",
    widths: [640, 1024, 1600, 2400],
    formats: ["avif", "webp"],
    files: [
      // The night window panes smear at q50; q65 with 4:4:4 keeps the stipple.
      { src: "hero-1-desk-night", avif: { q: "65", yuv: "444" } },
      // The densest grain of the set; q50 is the only setting within budget
      // and was verified clean on 100% crops.
      { src: "hero-2-cooking", avif: { q: "50", yuv: "420" } },
      { src: "hero-3-homework", avif: { q: "60", yuv: "420" } },
      { src: "hero-4-stretch", avif: { q: "60", yuv: "444" } },
      { src: "hero-5-cheer", avif: { q: "55", yuv: "444" } },
    ],
  },
  {
    dir: "sections",
    widths: [640, 1024, 1600, 1913],
    formats: ["avif", "webp"],
    // The dusk sky smears at q50; q70 with 4:4:4 keeps the brush streaks.
    files: [{ src: "cta-dusk", avif: { q: "70", yuv: "444" } }],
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
      { src: "companion-wave", id: "eri-wave" },
      { src: "companion-think", id: "eri-think" },
      { src: "companion-sleep", id: "eri-sleep" },
      { src: "companion-cheer", id: "eri-cheer" },
      { src: "companion-point", id: "eri-point" },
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

/** Install hints for the required tools (macOS Homebrew). */
const TOOL_INSTALL = {
  ffmpeg: "brew install ffmpeg",
  ffprobe: "brew install ffmpeg",
  cwebp: "brew install webp",
  avifenc: "brew install libavif",
};

function usage() {
  return [
    "Usage: node scripts/build-landing-art.mjs --src <art-dir> [options]",
    "  --src <dir>           Directory with the 35 owner-approved source PNGs (required)",
    "  --out <dir>           Output directory (default: src/assets/landing)",
    "  --placeholders <file> Generated placeholders module (default: src/features/landing/art/placeholders.generated.ts)",
    "  --files-out <file>    Generated image file list (default: src/features/landing/art/art-files.generated.json)",
    "  --report <file>       Write a JSON size report (for the PR asset table)",
  ].join("\n");
}

function parseArgs(argv) {
  const args = {
    out: "src/assets/landing",
    placeholders: "src/features/landing/art/placeholders.generated.ts",
    filesOut: "src/features/landing/art/art-files.generated.json",
  };
  const flags = ["--src", "--out", "--placeholders", "--files-out", "--report"];
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const value = argv[i + 1];
    if (flags.includes(flag) && value) {
      const key = flag.slice(2).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      args[key] = value;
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

function toolVersion(tool, versionArgs) {
  return execFileSync(tool, versionArgs, { stdio: ["ignore", "pipe", "pipe"] })
    .toString()
    .split("\n")
    .find((line) => line.trim().length > 0)
    ?.trim();
}

function checkTools() {
  const missing = [];
  for (const tool of Object.keys(TOOL_INSTALL)) {
    try {
      execFileSync("sh", ["-c", `command -v ${tool}`], { stdio: ["ignore", "pipe", "pipe"] });
    } catch {
      missing.push(tool);
    }
  }
  if (missing.length > 0) {
    for (const tool of missing) {
      console.error(`Missing required tool: ${tool}. Install it with: ${TOOL_INSTALL[tool]}`);
    }
    process.exit(1);
  }
  console.log(`Encoders: ${toolVersion("ffmpeg", ["-version"])}`);
  console.log(`Encoders: cwebp ${toolVersion("cwebp", ["-version"])}`);
  console.log(`Encoders: avifenc ${toolVersion("avifenc", ["--version"])}`);
}

function sha256File(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

/** Warn when a source PNG no longer matches the approved checksums. */
function verifySources(srcDir) {
  const checksumFile = join(import.meta.dirname, "landing-art-sources.sha256");
  if (!existsSync(checksumFile)) {
    console.warn(`Warning: checksum list not found at ${checksumFile}; skipping verification.`);
    return;
  }
  const expected = new Map();
  for (const line of readFileSync(checksumFile, "utf8").split("\n")) {
    const match = line.match(/^([0-9a-f]{64})\s+(.+)$/);
    const hash = match?.[1];
    const file = match?.[2];
    if (hash && file) expected.set(file, hash);
  }
  for (const group of GROUPS) {
    for (const entry of group.files) {
      const src = typeof entry === "string" ? entry : entry.src;
      const file = `${src}.png`;
      const actual = sha256File(join(srcDir, file));
      if (!expected.has(file)) {
        console.warn(`Warning: no approved checksum for ${file}; continuing.`);
      } else if (expected.get(file) !== actual) {
        console.warn(
          `Warning: ${file} differs from scripts/landing-art-sources.sha256; continuing.`,
        );
      }
    }
  }
}

function run(cmd, cmdArgs) {
  return execFileSync(cmd, cmdArgs, { stdio: ["ignore", "pipe", "pipe"] });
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

function toEntry(file) {
  return typeof file === "string" ? { src: file, id: file } : { id: file.src, ...file };
}

function build(args, scratch) {
  if (!existsSync(args.src)) {
    throw new Error(`Source directory not found: ${args.src}`);
  }
  verifySources(args.src);

  const report = { outputs: [], skipped: [], placeholders: [] };
  const placeholderUris = {};
  const produced = new Set();

  for (const group of GROUPS) {
    mkdirSync(join(args.out, group.dir), { recursive: true });
    for (const raw of group.files) {
      const { src, id, avif } = { avif: AVIF_DEFAULT, ...toEntry(raw) };
      const srcPath = join(args.src, `${src}.png`);
      if (!existsSync(srcPath)) {
        throw new Error(`Missing source PNG: ${srcPath}`);
      }
      const source = probeSize(srcPath);
      for (const width of group.widths) {
        if (width > source.width) {
          report.skipped.push({ id, width, reason: `wider than source (${source.width}px)` });
          continue;
        }
        const scaled = join(scratch, `${id}-${width}w.tmp.png`);
        run("ffmpeg", [
          "-hide_banner",
          "-loglevel",
          "error",
          "-y",
          "-i",
          srcPath,
          "-vf",
          `scale=${width}:-2:flags=lanczos`,
          scaled,
        ]);
        for (const format of group.formats) {
          const file = `${group.dir}/${id}-${width}w.${format}`;
          const dest = join(args.out, file);
          if (format === "avif") {
            run("avifenc", ["-q", avif.q, "-s", "6", "--yuv", avif.yuv, "-d", "10", scaled, dest]);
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
          report.outputs.push({ id, file, ...size, bytes });
          produced.add(file);
        }
      }

      if (group.dir === "hero" || group.dir === "sections") {
        const tiny = join(scratch, `${id}-placeholder.tmp.png`);
        const tinyWebp = join(scratch, `${id}-placeholder.tmp.webp`);
        run("ffmpeg", [
          "-hide_banner",
          "-loglevel",
          "error",
          "-y",
          "-i",
          srcPath,
          "-vf",
          `scale=${PLACEHOLDER_WIDTH}:-2:flags=lanczos`,
          tiny,
        ]);
        run("cwebp", ["-quiet", "-m", "6", "-q", "20", "-metadata", "none", tiny, "-o", tinyWebp]);
        const base64 = readFileSync(tinyWebp).toString("base64");
        placeholderUris[id] = `data:image/webp;base64,${base64}`;
        report.placeholders.push({ id, bytes: base64.length });
      }
    }
  }

  // Remove stale outputs this run no longer produces (e.g. renamed files).
  for (const group of GROUPS) {
    const dir = join(args.out, group.dir);
    for (const name of readdirSync(dir)) {
      if (
        (name.endsWith(".avif") || name.endsWith(".webp")) &&
        !produced.has(`${group.dir}/${name}`)
      ) {
        rmSync(join(dir, name));
        console.log(`  removed stale output ${group.dir}/${name}`);
      }
    }
  }

  // Biome formats object keys with `quoteProperties: "asNeeded"` and flags
  // `obj["key"]` where dot access works, so identifier-safe ids (privacy)
  // are emitted unquoted for keys and dot-accessed by the manifest.
  const jsKey = (id) => (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(id) ? id : JSON.stringify(id));
  const entries = Object.entries(placeholderUris)
    .map(([id, uri]) => `  ${jsKey(id)}:\n    ${JSON.stringify(uri)},`)
    .join("\n");
  mkdirSync(dirname(args.placeholders), { recursive: true });
  writeFileSync(
    args.placeholders,
    [
      "// GENERATED by `node scripts/build-landing-art.mjs --src <art-dir>` — do not edit by hand.",
      "// Tiny blurred placeholders (20px-wide WebP data URIs) for the hero and",
      "// section paintings, so the landing page can paint something before the",
      "// full image loads.",
      'import type { HeroArtId, SectionArtId } from "./art";',
      "",
      "export const LANDING_PLACEHOLDERS: Record<HeroArtId | SectionArtId, string> = {",
      entries,
      "};",
      "",
    ].join("\n"),
  );

  const files = [...report.outputs]
    .sort((a, b) => (a.file < b.file ? -1 : 1))
    .map(({ file, width, height, bytes }) => ({ file, width, height, bytes }));
  mkdirSync(dirname(args.filesOut), { recursive: true });
  writeFileSync(args.filesOut, `${JSON.stringify(files, null, 2)}\n`);

  if (args.report) {
    writeFileSync(args.report, `${JSON.stringify(report, null, 2)}\n`);
  }

  const totalBytes = report.outputs.reduce((sum, output) => sum + output.bytes, 0);
  console.log(
    `Built ${report.outputs.length} images (${(totalBytes / 1024).toFixed(0)} KB total), ` +
      `${report.skipped.length} widths skipped, ` +
      `${report.placeholders.length} placeholders.`,
  );
  for (const skipped of report.skipped) {
    console.log(`  skipped ${skipped.id} at ${skipped.width}w (${skipped.reason})`);
  }
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  checkTools();
  const scratch = mkdtempSync(join(tmpdir(), "landing-art-"));
  try {
    build(args, scratch);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

main();
