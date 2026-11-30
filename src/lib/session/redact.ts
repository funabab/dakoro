/**
 * Redaction for the cloud reader (PRD 8.2, TECH-STACK 7.4). On a device
 * without Gemini Nano the screen's text is read on the device, and this runs
 * on that text before any of it is sent to the cloud. Pure: no DOM and no
 * imports, so it is the same code under test as in the page.
 *
 * A redacted span becomes `[REDACTED:<kind>]`, so the model knows something
 * of that kind was there. The rule when in doubt is to redact: a wrong
 * redaction costs a little evidence; a miss sends private text off the device.
 *
 * It removes patterns, not meaning. By itself it catches a name only where
 * something marks it as one (a title, a greeting, a field label); the cloud
 * reader also passes in the names an on-device tagger found, which covers
 * most names in running text. The body of a message or a document, an amount
 * with no label and anything in a picture are not patterns, and stay. The notice a person
 * acknowledges before their first session says so.
 */

export type RedactionKind =
  | "email"
  | "card"
  | "cvv"
  | "iban"
  | "account"
  | "phone"
  | "id-number"
  | "otp"
  | "password"
  | "secret"
  | "address"
  | "number"
  | "name"
  | "dob"
  | "amount"
  | "ip"
  | "mac"
  | "link"
  | "wallet"
  | "plate";

export interface RedactOptions {
  /**
   * Text that is going to the cloud anyway and that the verdict depends on:
   * the goal and the key names. A name that appears in one of them is not
   * redacted, so "Email Ms. Okafor" can still be judged against the screen.
   * Only names are spared this way; every other kind is always redacted.
   */
  readonly keep?: readonly string[];
  /**
   * Names an on-device tagger found in a line (`name-finder.ts`). The
   * patterns here only catch a name that something marks as one; a tagger
   * also finds them in running text. Optional, so this file stays pure: the
   * caller loads the tagger and passes what it found. The `keep` rule
   * applies to these too.
   */
  readonly findNames?: (text: string) => readonly string[];
}

export interface RedactedText {
  text: string;
  /** how many spans of each kind were replaced */
  counts: Partial<Record<RedactionKind, number>>;
}

interface Span {
  start: number;
  end: number;
  kind: RedactionKind;
  /** lower wins when spans overlap */
  rank: number;
}

const digitsOf = (s: string) => s.replace(/\D/g, "");

function luhn(digits: string): boolean {
  let sum = 0;
  let dbl = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (dbl) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    dbl = !dbl;
  }
  return digits.length >= 13 && sum % 10 === 0;
}

function ibanOk(raw: string): boolean {
  const s = raw.replace(/\s+/g, "").toUpperCase();
  if (s.length < 15 || s.length > 34) return false;
  const moved = s.slice(4) + s.slice(0, 4);
  let rem = 0;
  for (const ch of moved) {
    const v = ch >= "A" ? String(ch.charCodeAt(0) - 55) : ch;
    for (const d of v) rem = (rem * 10 + (d.charCodeAt(0) - 48)) % 97;
  }
  return rem === 1;
}

/** A token that looks machine-made: long, mixed character classes, no dictionary shape. */
function looksLikeSecret(tok: string): boolean {
  if (tok.length < 24) return false;
  if (/^[0-9a-f]{32,}$/i.test(tok)) return true;
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/].filter((r) => r.test(tok)).length;
  if (classes < 3) return false;
  // paths, urls and camelCase identifiers are long too: require digits spread through the token
  const digits = digitsOf(tok).length;
  return digits >= 4 && !/^https?:/i.test(tok) && !tok.includes("/");
}

const KNOWN_SECRET =
  /\b(?:sk-[A-Za-z0-9_-]{16,}|sk_(?:live|test)_[A-Za-z0-9]{10,}|pk_(?:live|test)_[A-Za-z0-9]{10,}|rk_(?:live|test)_[A-Za-z0-9]{10,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|glpat-[A-Za-z0-9_-]{16,}|AKIA[0-9A-Z]{16}|ASIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,}|xox[abprs]-[A-Za-z0-9-]{10,}|ya29\.[A-Za-z0-9._-]{20,}|eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]+)?|npm_[A-Za-z0-9]{20,}|hf_[A-Za-z0-9]{20,}|SG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,})/g;
const PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----.*/g;
const EMAIL = /[A-Za-z0-9._%+-]+\s?@\s?[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
const IBAN = /\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){2,7}(?:[ ]?[A-Z0-9]{1,4})?\b/g;
const CARD = /(?<![\d.,])(?:\d[ -]?){12,18}\d(?![\d.,]\d)/g;
const SSN = /\b\d{3}-\d{2}-\d{4}\b/g;
const PHONE = /(?<![\w.,])(?:\+|00)?\(?\d{1,4}\)?(?:[ .-]?\(?\d{1,4}\)?){2,6}(?![\w]|[.,]\d)/g;
const LONG_NUMBER = /(?<![\d.,])\d{9,}(?![.,]?\d)/g;
const KEYED_SECRET =
  /(?<![A-Za-z])(pass(?:word|code|phrase)?|passwd|pwd|secret|api[ _-]?key|access[ _-]?key|auth[ _-]?token|token|bearer|client[ _-]?secret|private[ _-]?key|recovery (?:code|key|phrase)|seed phrase)\b\s*(?:[:=]|\bis\b)\s*(\S.*?)(?=\s{2,}|[,;]\s|$)/gi;
const KEYED_OTP =
  /\b(otp|one[- ]time|verification|security|login|sign[- ]?in|auth(?:entication)?|2fa|two[- ]factor|passcode|pin|code)\b[^0-9]{0,40}?\b(\d{4,8}|\d{3}[ -]\d{3})\b/gi;
const OTP_BEFORE =
  /\b(\d{4,8}|\d{3}[ -]\d{3})\b(?=[^0-9]{0,24}\b(?:is your|verification code|security code|one[- ]time|otp)\b)/gi;
const KEYED_CVV = /\b(cvv2?|cvc2?|csc|security code)\b[^0-9]{0,12}(\d{3,4})\b/gi;
const KEYED_ACCOUNT =
  /\b(account|acct|a\/c|routing|sort code|swift|bic|nuban|iban|bvn|nin|ssn|tax id|tin|passport|licen[cs]e|national id|member(?:ship)? (?:no|number|id)|policy (?:no|number))\b[^0-9]{0,24}?((?:\d[\d -]{4,24}\d)|(?:\d{2}-\d{2}-\d{2}))/gi;
const STREET =
  /(?<![#№]\s?)\b\d{1,5}[A-Za-z]?,?\s+(?:[A-Z][A-Za-z'’.-]+\s+){1,4}(?:Street|St|Avenue|Ave|Road|Rd|Lane|Ln|Drive|Dr|Boulevard|Blvd|Way|Court|Ct|Close|Crescent|Cres|Place|Pl|Terrace|Square|Sq|Highway|Hwy|Parkway|Pkwy)\b\.?(?:,?\s+(?:Apt|Apartment|Suite|Ste|Unit|Flat|#)\s*\w+)?/g;
const US_ZIP = /\b[A-Z]{2}\s+\d{5}(?:-\d{4})?\b/g;
const UK_POSTCODE = /\b[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}\b/g;
const PO_BOX = /\bP\.?\s?O\.?\s?Box\s+\d+\b/gi;

// --- more kinds (PRD 8.2: redact as much as can be done reliably) ---
const DATE =
  "(?:\\d{1,2}[\\/.-]\\d{1,2}[\\/.-]\\d{2,4}|\\d{4}[\\/.-]\\d{1,2}[\\/.-]\\d{1,2}|\\d{1,2}(?:st|nd|rd|th)?\\s+[A-Z][a-z]{2,8},?\\s+\\d{4}|[A-Z][a-z]{2,8}\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4})";
const KEYED_DOB = new RegExp(
  `\\b(date of birth|birth ?date|birthday|d\\.?o\\.?b\\.?|born(?: on)?)\\b[^0-9A-Za-z]{0,6}(${DATE})`,
  "gi",
);
const IPV4 =
  /(?<![\w.])(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?::\d{2,5})?(?![\w.]*\d)/g;
const IPV6 = /(?<![\w:])(?:[0-9a-f]{1,4}:){4,7}[0-9a-f]{1,4}(?![\w:])/gi;
const MAC = /(?<![\w:-])(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}(?![\w:-])/gi;
/** The part of a link after "?" or "#": session ids, tokens, emails, search words. */
const LINK_PRIVATE_PART =
  /(?:https?:\/\/)?(?:[\w-]+\.)+[a-z]{2,}(?::\d+)?(?:\/[^\s?#]*)?([?#][^\s]+)/gi;
const WALLET =
  /\b(?:0x[a-fA-F0-9]{40}|bc1[a-z0-9]{25,62}|[13][a-km-zA-HJ-NP-Z1-9]{25,34}|T[a-km-zA-HJ-NP-Z1-9]{33})\b/g;
/** UK National Insurance number: two letters, six digits, one letter. */
const UK_NINO = /\b[A-Z]{2}\s?\d{2}\s?\d{2}\s?\d{2}\s?[A-D]\b/g;
/** US employer identification number. */
const US_EIN = /(?<![\d-])\d{2}-\d{7}(?![\d-])/g;
/** EU and UK VAT numbers with their country prefix. */
const VAT = /\b(?:GB|IE|DE|FR|NL|ES|IT|BE|AT|PL|PT|SE|DK|FI)\s?\d{8,12}\b/g;
const KEYED_TAX =
  /\b(vat(?: reg(?:istration)?)?(?: no| number)?|tin|utr|ein|tax (?:id|no|number|ref(?:erence)?)|national insurance(?: no| number)?|ni number|nhs (?:no|number)|driving licen[cs]e(?: no| number)?|voter(?:'s)? (?:id|card)(?: no| number)?)\b[^A-Za-z0-9]{0,6}([A-Z]{0,6}\d[\dA-Z -]{5,18}[\dA-Z])/gi;
const MONEY =
  "(?:[$£€₦¥₹]\\s?\\d[\\d,]*(?:\\.\\d+)?[kKmM]?|\\d[\\d,]*(?:\\.\\d+)?\\s?(?:USD|NGN|EUR|GBP|naira|dollars|pounds|euros))";
const KEYED_AMOUNT = new RegExp(
  `\\b(balance|salary|net pay|gross pay|take[- ]home|income|wages?|earnings|credit limit|overdraft|net worth|savings|you owe|amount owed|outstanding|available)\\b[^0-9\\n]{0,24}?(-?${MONEY})`,
  "gi",
);
const NAME_WORD = "[A-Z][\\p{L}'’-]+";
/** One to three capitalised words on one run of single spaces, an initial allowed. */
const NAME = `(?:[A-Z]\\.[ ])?${NAME_WORD}(?:[ ](?:[A-Z]\\.|${NAME_WORD})){0,2}`;
/** A label in any letter case, without making the name's capitals optional. */
const anyCase = (label: string) => label.replace(/[a-z]/g, (c) => `[${c}${c.toUpperCase()}]`);
/** A name after a title: "Ms. Okafor", "Dr Amina Bello". */
const TITLED_NAME = new RegExp(
  `\\b(?:Mr|Mrs|Ms|Miss|Mx|Dr|Prof|Sir|Madam|Alhaji|Alhaja|Chief|Engr|Barr)\\.?[ ](${NAME})`,
  "gu",
);
/** A name being greeted: "Hi Jordan,", "Dear Adaeze:". The punctuation is what marks it. */
const GREETED_NAME = new RegExp(
  `\\b(?:${["dear", "hi", "hello", "hey", "thanks", "thank you"].map(anyCase).join("|")}),?[ ](${NAME})(?=[ ]?[,!:])`,
  "gu",
);
/** A name signing off: "Regards, Priya Kapoor", at the end of its line. */
const SIGNED_NAME = new RegExp(
  `\\b(?:${["regards", "best regards", "kind regards", "warm regards", "sincerely", "yours sincerely", "yours faithfully", "cheers", "best"].map(anyCase).join("|")}),[ ](${NAME})[ ]?$`,
  "gu",
);
/** A name after its field label: "Full name: Jordan Morales", "From: A. Okafor". */
const LABELLED_NAME = new RegExp(
  `(?:^|[\\s(])(?:${["full name", "first name", "last name", "surname", "name", "account holder", "cardholder", "card holder", "patient", "from", "to", "cc", "bcc", "attn", "signed", "sent by", "prepared for"].map(anyCase).join("|")})[ ]?:[ ]{0,2}(${NAME})`,
  "gu",
);
/** Words that follow a greeting or a title and are not a person. */
const NOT_A_NAME =
  /^(?:Mr|Mrs|Ms|Miss|Mx|Dr|Prof|Required|Optional|None|Unknown|Me|All|Team|Everyone|There|Sir|Madam|Customer|Support|Sales|Hiring|Admin|You|Again|God|So|For|In|On|To|The|And|Me|Us|Inbox|Sent|Drafts)\b/;

/** Nigerian plates (KJA-123-AB, ABC 123 DE) and the current UK shape (AB12 CDE). */
const PLATE = /\b(?:[A-Z]{3}[ -]?\d{3}[ -]?[A-Z]{2}|[A-Z]{2}\d{2}[ ][A-Z]{3})\b/g;

function collect(
  text: string,
  keep: readonly string[],
  findNames?: (text: string) => readonly string[],
): Span[] {
  const spans: Span[] = [];
  const add = (start: number, end: number, kind: RedactionKind, rank: number) => {
    if (end > start) spans.push({ start, end, kind, rank });
  };
  const each = (re: RegExp, fn: (m: RegExpExecArray) => void) => {
    re.lastIndex = 0;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      fn(m);
      if (m[0].length === 0) re.lastIndex++;
    }
  };
  /** span of capture group `g` (searched from the end of the match, where the value sits) */
  const groupSpan = (m: RegExpExecArray, g: number): [number, number] => {
    const at = m.index + m[0].lastIndexOf(m[g] ?? "");
    return [at, at + (m[g] ?? "").length];
  };

  each(PRIVATE_KEY, (m) => add(m.index, m.index + m[0].length, "secret", 0));
  each(KNOWN_SECRET, (m) => add(m.index, m.index + m[0].length, "secret", 0));
  each(KEYED_SECRET, (m) => {
    const [a, b] = groupSpan(m, 2);
    const value = (m[2] ?? "").trim();
    // "Password" used as a heading or in a sentence ("Password is required") is not a secret value
    if (
      value.length < 3 ||
      /^(required|incorrect|wrong|too|not|invalid|weak|strong|must|should|reset|changed|updated|expired|hidden|empty|missing)\b/i.test(
        value,
      )
    )
      return;
    const kind: RedactionKind = /^pass|^pwd/i.test(m[1] ?? "") ? "password" : "secret";
    add(a, b, kind, 1);
  });
  each(EMAIL, (m) => add(m.index, m.index + m[0].length, "email", 2));
  each(IBAN, (m) => {
    if (ibanOk(m[0])) add(m.index, m.index + m[0].length, "iban", 3);
  });
  each(CARD, (m) => {
    const d = digitsOf(m[0]);
    const grouped = /^\d{4}([ -])\d{4}\1\d{4}\1\d{1,7}$/.test(m[0].trim());
    if (d.length >= 13 && d.length <= 19 && (luhn(d) || grouped))
      add(m.index, m.index + m[0].trimEnd().length, "card", 3);
  });
  each(KEYED_CVV, (m) => add(...groupSpan(m, 2), "cvv", 3));
  each(SSN, (m) => add(m.index, m.index + m[0].length, "id-number", 4));
  each(KEYED_ACCOUNT, (m) => add(...groupSpan(m, 2), "account", 4));
  each(KEYED_OTP, (m) => add(...groupSpan(m, 2), "otp", 5));
  each(OTP_BEFORE, (m) => add(m.index, m.index + (m[1] ?? "").length, "otp", 5));
  each(PHONE, (m) => {
    const raw = m[0].trim();
    const d = digitsOf(raw);
    const intl = /^(\+|00)/.test(raw);
    if (d.length > 15 || d.length < (intl ? 8 : 10)) return;
    // dates, times, ranges and plain separators-free numbers are handled elsewhere
    if (/^\d{4}[-./]\d{1,2}[-./]\d{1,2}/.test(raw) || /^\d{1,2}[-./]\d{1,2}[-./]\d{2,4}/.test(raw))
      return;
    if (!intl && !/[ ().-]/.test(raw)) return;
    // "158.0.7204.93": four dotted groups are a version or an address, not a phone number
    if (/^\d+(?:\.\d+){3,}$/.test(raw)) return;
    // a run of small groups ("1 2 3 4 5 6 7 8 9 10") is a table row or ruler, not a phone number
    const groups = raw.split(/[ .-]+/);
    if (!intl && groups.filter((g) => digitsOf(g).length <= 2).length > 2) return;
    // "2024 2025 2026": a list of years
    if (groups.every((g) => /^(19|20)\d{2}$/.test(g))) return;
    // "OPR-2026-4471982": a reference number that continues a lettered prefix, not a phone number
    if (!intl && /[A-Za-z]{2,}-$/.test(text.slice(0, m.index))) return;
    add(m.index, m.index + raw.length, "phone", 6);
  });
  each(LONG_NUMBER, (m) => add(m.index, m.index + m[0].length, "number", 8));
  each(KEYED_DOB, (m) => add(...groupSpan(m, 2), "dob", 3));
  each(KEYED_TAX, (m) => add(...groupSpan(m, 2), "id-number", 3));
  each(UK_NINO, (m) => add(m.index, m.index + m[0].length, "id-number", 4));
  each(US_EIN, (m) => add(m.index, m.index + m[0].length, "id-number", 4));
  each(VAT, (m) => add(m.index, m.index + m[0].length, "id-number", 4));
  each(MAC, (m) => add(m.index, m.index + m[0].length, "mac", 4));
  each(IPV6, (m) => add(m.index, m.index + m[0].length, "ip", 4));
  each(IPV4, (m) => {
    // "1.2.3.4" inside a version string ("v1.2.3.4", "version 10.0.19045.1") is not an address
    if (/(?:\bv|version\s*|build\s*)$/i.test(text.slice(0, m.index))) return;
    add(m.index, m.index + m[0].length, "ip", 4);
  });
  each(WALLET, (m) => add(m.index, m.index + m[0].length, "wallet", 2));
  each(LINK_PRIVATE_PART, (m) => {
    // the host and the path stay: they are what says which page this is
    const [a, b] = groupSpan(m, 1);
    add(a + 1, b, "link", 6);
  });
  each(KEYED_AMOUNT, (m) => add(...groupSpan(m, 2), "amount", 6));
  const lowerKeep = keep.map((entry) => entry.toLowerCase());
  const name = (m: RegExpExecArray) => {
    const value = (m[1] ?? "").replace(/[.'’-]+$/, "");
    if (value.length < 2 || NOT_A_NAME.test(value)) return;
    // a name the goal or a key name already carries is what the task is about
    const lower = value.toLowerCase();
    const parts = lower.split(/\s+/).filter((part) => part.length > 1 && !part.endsWith("."));
    if (
      lowerKeep.some(
        (entry) =>
          entry.includes(lower) ||
          parts.some((part) =>
            new RegExp(`\\b${part.replace(/[^\p{L}]/gu, "")}\\b`, "u").test(entry),
          ),
      )
    )
      return;
    const [a] = groupSpan(m, 1);
    add(a, a + value.length, "name", 7);
  };
  each(PLATE, (m) => add(m.index, m.index + m[0].length, "plate", 7));
  // names a tagger found anywhere in the line, under the same keep rule
  for (const found of findNames?.(text) ?? []) {
    if (found.length < 3 || NOT_A_NAME.test(found)) continue;
    const lower = found.toLowerCase();
    const parts = lower.split(/\s+/).filter((part) => part.length > 1 && !part.endsWith("."));
    if (
      lowerKeep.some(
        (entry) =>
          entry.includes(lower) ||
          parts.some((part) =>
            new RegExp(`\\b${part.replace(/[^\p{L}]/gu, "")}\\b`, "u").test(entry),
          ),
      )
    ) {
      continue;
    }
    for (let at = text.indexOf(found); at !== -1; at = text.indexOf(found, at + found.length)) {
      add(at, at + found.length, "name", 7);
    }
  }
  each(TITLED_NAME, name);
  each(GREETED_NAME, name);
  each(SIGNED_NAME, name);
  each(LABELLED_NAME, name);
  each(STREET, (m) => add(m.index, m.index + m[0].length, "address", 7));
  each(PO_BOX, (m) => add(m.index, m.index + m[0].length, "address", 7));
  each(US_ZIP, (m) => add(m.index, m.index + m[0].length, "address", 7));
  each(UK_POSTCODE, (m) => add(m.index, m.index + m[0].length, "address", 7));
  // any other long machine-made token
  each(/[A-Za-z0-9_+=-]{24,}/g, (m) => {
    if (looksLikeSecret(m[0])) add(m.index, m.index + m[0].length, "secret", 9);
  });
  return spans;
}

/** Redacts one line of text. */
export function redactText(text: string, options: RedactOptions = {}): RedactedText {
  // an earlier pass's placeholders are never re-read
  if (!text) return { text, counts: {} };
  const spans = collect(text, options.keep ?? [], options.findNames).sort(
    (a, b) => a.rank - b.rank || a.start - b.start || b.end - a.end,
  );
  const kept: Span[] = [];
  for (const s of spans) {
    const hit = kept.find((k) => s.start < k.end && k.start < s.end);
    if (!hit) kept.push({ ...s });
    else if (hit.rank === s.rank || s.rank > hit.rank) {
      // overlapping lower-priority span: widen the kept one so nothing of either leaks
      hit.start = Math.min(hit.start, s.start);
      hit.end = Math.max(hit.end, s.end);
    }
  }
  kept.sort((a, b) => a.start - b.start);
  // widening can make kept spans touch: merge
  const merged: Span[] = [];
  for (const s of kept) {
    const last = merged[merged.length - 1];
    if (last && s.start < last.end) last.end = Math.max(last.end, s.end);
    else merged.push(s);
  }
  const counts: Partial<Record<RedactionKind, number>> = {};
  let out = "";
  let at = 0;
  for (const s of merged) {
    out += `${text.slice(at, s.start)}[REDACTED:${s.kind}]`;
    counts[s.kind] = (counts[s.kind] ?? 0) + 1;
    at = s.end;
  }
  return { text: out + text.slice(at), counts };
}

export interface TextLine {
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
}

const FIELD_LABEL =
  /^(?:(?:current|new|old|confirm|re-?enter|repeat)\s+)?(password|passcode|passphrase|pin|otp|cvv2?|cvc2?|security code|verification code|one[- ]time (?:code|password)|api key|secret(?: key)?|access token|token|recovery (?:code|key|phrase)|card number|account number|routing number|sort code|iban)\s*[:*]?$/i;

const labelKind = (label: string): RedactionKind =>
  /cvv|cvc/i.test(label)
    ? "cvv"
    : /card/i.test(label)
      ? "card"
      : /account|routing|sort|iban/i.test(label)
        ? "account"
        : /otp|verification|one|security code|pin/i.test(label)
          ? "otp"
          : /api|secret|token|recovery/i.test(label)
            ? "secret"
            : "password";

/**
 * Redacts a whole screen of OCR lines. Besides the per-line patterns, a line that is ONLY a field label
 * ("Password", "CVV", "Card number", ...) causes the value beside it (same row, to the right) or just under it to be
 * replaced whole, because the label and its value are usually separate OCR boxes.
 */
export function redactLines<T extends TextLine>(
  lines: readonly T[],
  options: RedactOptions = {},
): { lines: T[]; counts: Partial<Record<RedactionKind, number>> } {
  const counts: Partial<Record<RedactionKind, number>> = {};
  const bump = (c: Partial<Record<RedactionKind, number>>) => {
    for (const [k, v] of Object.entries(c))
      counts[k as RedactionKind] = (counts[k as RedactionKind] ?? 0) + (v ?? 0);
  };
  const out = lines.map((l) => {
    const r = redactText(l.text, options);
    bump(r.counts);
    return { ...l, text: r.text };
  });
  lines.forEach((label, i) => {
    const m = FIELD_LABEL.exec(label.text.trim());
    if (!m) return;
    const kind = labelKind(m[1] ?? "");
    const cy = label.y + label.h / 2;
    let best = -1;
    let bestD = Infinity;
    lines.forEach((v, j) => {
      if (j === i || FIELD_LABEL.test(v.text.trim())) return;
      const vy = v.y + v.h / 2;
      const sameRow =
        Math.abs(vy - cy) <= label.h * 0.8 &&
        v.x >= label.x + label.w - 2 &&
        v.x - (label.x + label.w) <= label.h * 14;
      const below =
        v.y >= label.y + label.h * 0.5 &&
        v.y - (label.y + label.h) <= label.h * 2.2 &&
        v.x < label.x + label.w &&
        v.x + v.w > label.x;
      if (!sameRow && !below) return;
      const d = sameRow ? v.x - (label.x + label.w) : (v.y - label.y) * 4;
      if (d < bestD) {
        bestD = d;
        best = j;
      }
    });
    if (best < 0) return;
    const value = (lines[best]?.text ?? "").trim();
    // a value is short and has no sentence shape; helper text ("Must be 8 characters") stays
    if (
      value.split(/\s+/).length > 4 ||
      /^(forgot|show|hide|must|at least|enter|required|remember|sign|log)\b/i.test(value)
    )
      return;
    const current = out[best];
    if (!current || current.text === `[REDACTED:${kind}]`) return;
    out[best] = { ...current, text: `[REDACTED:${kind}]` };
    counts[kind] = (counts[kind] ?? 0) + 1;
  });
  return { lines: out, counts };
}
