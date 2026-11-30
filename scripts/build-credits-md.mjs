// CREDITS.md is written from the same list the /credits page renders
// (src/features/legal/credits.ts), so the page and the document cannot
// drift apart.
//
//   node scripts/build-credits-md.mjs           writes CREDITS.md
//   node scripts/build-credits-md.mjs --check   fails when CREDITS.md differs
//
// The check runs in the pre-commit hook and in CI's lint job.
import { readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";

// Node runs the TypeScript data files as they are, but the app's imports
// carry no extension; add ".ts" where a relative import does not resolve.
registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (error) {
      if (!specifier.startsWith(".")) throw error;
      return nextResolve(`${specifier}.ts`, context);
    }
  },
});

const { CREDIT_GROUPS, CREDITS_CONTACT, CREDITS_INTRO, OWN_WORK } = await import(
  "../src/features/legal/credits.ts"
);

const FILE = new URL("../CREDITS.md", import.meta.url);

/** Text safe inside a table cell. */
const cell = (text) => text.replaceAll("|", "\\|");
const link = (text, url) => (url ? `[${cell(text)}](${url})` : cell(text));

function section(group) {
  const rows = group.credits.map(
    (credit) =>
      `| ${link(credit.name, credit.source)} | ${cell(credit.by)} | ${cell(credit.use ?? "")} | ${link(credit.licence, credit.licenceUrl)} |`,
  );
  return [
    `## ${group.title}`,
    "",
    group.lead,
    "",
    "| What | By | Used for | Licence or terms |",
    "| --- | --- | --- | --- |",
    ...rows,
    ...(group.note ? ["", group.note] : []),
    "",
  ];
}

const markdown = [
  "# Credits",
  "",
  "<!-- Generated from src/features/legal/credits.ts by `pnpm credits:md`. Do not edit by hand. -->",
  "",
  CREDITS_INTRO,
  "",
  "The same list is the app's credits page, `/credits`.",
  "",
  ...CREDIT_GROUPS.flatMap(section),
  `## ${OWN_WORK.title}`,
  "",
  `${OWN_WORK.text} The source code is at ${OWN_WORK.sourceUrl}.`,
  "",
  "## Something missing?",
  "",
  `If your work is here without the right credit, write to ${CREDITS_CONTACT}.`,
  "",
].join("\n");

if (process.argv.includes("--check")) {
  let current = "";
  try {
    current = readFileSync(FILE, "utf8");
  } catch {
    // A missing file differs from the list too.
  }
  if (current !== markdown) {
    console.error(
      "CREDITS.md is out of date with src/features/legal/credits.ts. Run `pnpm credits:md` and commit the result.",
    );
    process.exit(1);
  }
  console.log("CREDITS.md matches the credits list.");
} else {
  writeFileSync(FILE, markdown);
  console.log("Wrote CREDITS.md.");
}
