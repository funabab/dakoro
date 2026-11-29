/**
 * Splits Buddy's streamed reply into the chunks the voice speaks (PRD 9.9).
 * A chunk ends at a sentence end, or at a comma or semicolon once the pending
 * clause is longer than ~80 characters, so the first words reach the voice
 * before a long sentence is finished. Chunks always end between words: the
 * only cut points are punctuation followed by whitespace, plus `flush()` at
 * the very end of the reply.
 *
 * The reader has to be careful with full stops that do not end a sentence:
 * abbreviations ("Dr."), initialisms ("U.S."), dotted forms ("e.g.") and
 * numbers ("3.14", "1.2.3") must not be cut. Commas and semicolons only count
 * when whitespace follows, so thousands separators ("1,234") stay whole.
 */

export const LONG_CLAUSE_CHARS = 80;

export interface ReplyChunkerOptions {
  /** The length a clause may reach before a comma or semicolon splits it. */
  readonly clauseChars?: number;
}

export interface ReplyChunker {
  /** Adds streamed text and returns every chunk that is now complete. */
  push(text: string): string[];
  /** Returns the rest of the reply; call once, after the stream ends. */
  flush(): string[];
}

/**
 * Words whose full stop belongs to the word. Matching is case-insensitive and
 * strips a dotted tail, so "U.S." is caught by the initialism rule instead.
 */
const ABBREVIATIONS = new Set([
  "al",
  "approx",
  "ca",
  "cf",
  "co",
  "corp",
  "dept",
  "dr",
  "etc",
  "fig",
  "figs",
  "inc",
  "jr",
  "ltd",
  "mr",
  "mrs",
  "ms",
  "p",
  "pp",
  "prof",
  "rev",
  "sr",
  "st",
  "vs",
  "viz",
  "vol",
]);

/** A full stop, question mark or ellipsis, optional closing quotes, then space. */
const SENTENCE_END = /[.!?…]+["'”’)\]]*(?=\s)/g;
const CLAUSE_END = /[,;](?=\s)/g;
const WORD_BEFORE = /([\p{L}\p{N}]+(?:\.[\p{L}\p{N}]+)*)$/u;

function clean(chunk: string): string {
  return chunk.replace(/\s+/g, " ").trim();
}

/** True when the period before `index` closes an abbreviation, not a sentence. */
function isAbbreviation(text: string, index: number): boolean {
  const before = WORD_BEFORE.exec(text.slice(0, index));
  if (!before?.[1]) return false;
  const token = before[1].toLowerCase();
  const parts = token.split(".");
  // A dotted number (1.2.3, 3.14) is a number, not a sentence end.
  if (parts.length > 1 && parts.every((part) => /^\p{N}+$/u.test(part))) return true;
  // U.S, e.g and Ph.D are initialisms, and J. Smith starts with an initial.
  if (parts.every((part) => part.length === 1) && /^\p{L}$/u.test(parts[0] ?? "")) {
    return true;
  }
  const last = parts.at(-1) ?? "";
  if (last.length === 1 && /^\p{L}$/u.test(last)) return true;
  if (parts.length > 1) return false;
  // "No. 5" is a numbered reference, but "No." ends a sentence. Months and
  // weekdays ("Sat.", "Mar.") are ordinary words at a sentence end.
  if (token === "no" || token === "nos") {
    return /^\.\s*\p{N}/u.test(text.slice(index));
  }
  return ABBREVIATIONS.has(token);
}

function sentenceEnd(text: string): { cut: number; resume: number } | null {
  SENTENCE_END.lastIndex = 0;
  for (let match = SENTENCE_END.exec(text); match; match = SENTENCE_END.exec(text)) {
    const punctuation = match[0].replace(/["'”’)\]]+$/, "");
    const periodsOnly = /^\.+$/.test(punctuation);
    if (periodsOnly && punctuation.length === 1 && isAbbreviation(text, match.index)) {
      continue;
    }
    const resume = match.index + match[0].length;
    // `match[0]` stops before the whitespace; the next read skips it.
    return { cut: match.index + match[0].length, resume };
  }
  return null;
}

function clauseEnd(text: string, minimum: number): { cut: number; resume: number } | null {
  CLAUSE_END.lastIndex = 0;
  let first: { cut: number; resume: number } | null = null;
  let last: { cut: number; resume: number } | null = null;
  for (let match = CLAUSE_END.exec(text); match; match = CLAUSE_END.exec(text)) {
    const boundary = { cut: match.index + 1, resume: match.index + 1 };
    if (boundary.cut >= minimum) {
      first = boundary;
      break;
    }
    if (boundary.cut >= minimum / 2) last = boundary;
  }
  return first ?? last;
}

export function createReplyChunker(options: ReplyChunkerOptions = {}): ReplyChunker {
  const clauseChars = options.clauseChars ?? LONG_CLAUSE_CHARS;
  let buffer = "";

  function take(cut: number, resume: number, chunks: string[]): void {
    const chunk = clean(buffer.slice(0, cut));
    if (chunk.length > 0) chunks.push(chunk);
    buffer = buffer.slice(resume).replace(/^\s+/, "");
  }

  return {
    push(text) {
      buffer += text;
      const chunks: string[] = [];
      for (;;) {
        const sentence = sentenceEnd(buffer);
        const clause = buffer.length >= clauseChars ? clauseEnd(buffer, clauseChars) : null;
        if (sentence && (!clause || sentence.cut <= clause.cut)) {
          take(sentence.cut, sentence.resume, chunks);
          continue;
        }
        if (clause) {
          take(clause.cut, clause.resume, chunks);
          continue;
        }
        break;
      }
      return chunks;
    },

    flush() {
      const chunk = clean(buffer);
      buffer = "";
      return chunk.length > 0 ? [chunk] : [];
    },
  };
}
