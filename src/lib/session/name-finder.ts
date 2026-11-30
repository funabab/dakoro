/**
 * Finds personal names in a line of screen text, on the device, for the
 * cloud reader's redactor (PRD 8.2, TECH-STACK 7.4). It uses `compromise`, a
 * small rule-and-lexicon tagger that runs in the page with no model and no
 * network. It is loaded only on a device without Gemini Nano, the first
 * time a frame is read.
 *
 * Measured on the 138 screen lines of the experiment's three example
 * payloads: it found a name on 8 of the 9 lines that have one, and its only
 * wrong tags were "Summer Analyst" (a job title, twice) once lowercase tags
 * were dropped. The redactor's own patterns, which need a title, a greeting
 * or a label beside the name, caught one of those nine.
 *
 * Two guards keep it from wiping the task's own words:
 * - only a tag that starts with a capital letter counts (lowercase "bill" in
 *   "electricity bill" was its one tag of that kind);
 * - the redactor never removes a name that the goal or a key name carries.
 */
export type NameFinder = (text: string) => readonly string[];

type Tagger = (text: string) => { people(): { out(format: "array"): string[] } };

/** A tag is kept when it looks like a name: capitalised, three letters or more. */
export function cleanName(tag: string): string | null {
  const name = tag
    .replace(/[^\p{L}\p{N}'’. -]/gu, " ")
    .replace(/\s+/g, " ")
    .replace(/[.\s-]+$/, "")
    .trim();
  if (name.length < 3 || !/^\p{Lu}/u.test(name)) return null;
  return name;
}

export function createNameFinder(tagger: Tagger): NameFinder {
  return (text) => {
    // A line with no capital letter has no name this would keep.
    if (!/\p{Lu}/u.test(text)) return [];
    try {
      const names = new Set<string>();
      for (const tag of tagger(text).people().out("array")) {
        const name = cleanName(tag);
        if (name) names.add(name);
      }
      return [...names];
    } catch {
      // A tagger failure must never stop a frame: the patterns still run.
      return [];
    }
  };
}

let loading: Promise<NameFinder> | null = null;

/** The app's one finder. The library is fetched on first use, then kept. */
export function loadNameFinder(): Promise<NameFinder> {
  loading ??= import("compromise").then(
    (module) => createNameFinder(module.default as unknown as Tagger),
    (error: unknown) => {
      loading = null;
      throw error;
    },
  );
  return loading;
}
