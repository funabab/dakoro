import { describe, expect, it } from "vitest";
import { redactLines, redactText } from "./redact";

/**
 * The redactor's checks, ported from the experiment that validated the cloud
 * reader (TECH-STACK 7.4): 68 single-line cases and one form whose labels and
 * values are separate boxes. `gone` must not survive, `kinds` must appear as
 * placeholders, `keep` must survive, and `same` means the line is untouched.
 */
interface Expectation {
  gone?: string[];
  kinds?: string[];
  keep?: string[];
  same?: boolean;
}

const CASES: [name: string, input: string, expected: Expectation][] = [
  [
    "email",
    "To: daniel.reyes@northwind.co, cc ms.okafor+hr@lumen-health.org",
    { gone: ["daniel.reyes", "okafor+hr"], kinds: ["email"], keep: ["To:"] },
  ],
  [
    "email with OCR space",
    "priya-k @example.com commented",
    { gone: ["priya-k", "example.com"], kinds: ["email"] },
  ],
  [
    "card grouped",
    "Card 4242 4242 4242 4242 exp 12/28",
    { gone: ["4242 4242"], kinds: ["card"], keep: ["exp"] },
  ],
  ["card dashes", "5555-5555-5555-4444", { gone: ["5555"], kinds: ["card"] }],
  ["card solid luhn", "Visa 4111111111111111", { gone: ["4111"], kinds: ["card"] }],
  ["card OCR misread still grouped", "4242 4242 4242 4243", { gone: ["4243"], kinds: ["card"] }],
  ["amex", "3782 822463 10005", { gone: ["822463"] }],
  ["cvv", "CVV 123", { gone: ["123"], kinds: ["cvv"] }],
  ["cvc colon", "Security code: 9471", { gone: ["9471"] }],
  ["iban", "IBAN GB82 WEST 1234 5698 7654 32", { gone: ["WEST 1234"], kinds: ["iban"] }],
  ["iban solid", "DE89370400440532013000", { gone: ["3704"], kinds: ["iban"] }],
  ["account keyed", "Account number: 0123456789", { gone: ["0123456789"], kinds: ["account"] }],
  ["account short keyed", "Acct 4471-2290", { gone: ["4471-2290"], kinds: ["account"] }],
  ["routing", "Routing 021000021", { gone: ["021000021"] }],
  ["sort code", "Sort code 20-00-00", { gone: ["20-00-00"], kinds: ["account"] }],
  ["long bare number", "Ref 20261130004417", { gone: ["20261130004417"], kinds: ["number"] }],
  [
    "phone intl",
    "Call +234 803 123 4567 now",
    { gone: ["803 123"], kinds: ["phone"], keep: ["Call", "now"] },
  ],
  ["phone us", "(415) 555-0132", { gone: ["555-0132"], kinds: ["phone"] }],
  ["phone dots", "415.555.0132", { gone: ["555.0132"], kinds: ["phone"] }],
  ["phone uk", "020 7946 0958", { gone: ["7946"], kinds: ["phone"] }],
  ["phone short intl", "+44 7911 123456", { gone: ["7911"], kinds: ["phone"] }],
  ["ssn", "SSN 078-05-1120", { gone: ["078-05-1120"] }],
  ["otp keyed", "Your verification code is 482913", { gone: ["482913"], kinds: ["otp"] }],
  ["otp before", "482913 is your Glintpost login code", { gone: ["482913"], kinds: ["otp"] }],
  ["otp split", "Enter the code 482 913 to sign in", { gone: ["482 913"] }],
  ["otp one-time", "One-time passcode: 77120", { gone: ["77120"] }],
  ["password keyed", "password: hunter2!A", { gone: ["hunter2"], kinds: ["password"] }],
  [
    "password is",
    "Your temporary password is Tr0ub4dor&3",
    { gone: ["Tr0ub4dor"], kinds: ["password"] },
  ],
  ["pwd env", "DB_PASSWORD=s3cr3t-value", { gone: ["s3cr3t"] }],
  ["api key env", "API_KEY=9f8e7d6c5b4a39281706f5e4d3c2b1a0", { gone: ["9f8e7d6c"] }],
  [
    "openai-like",
    "sk-proj-abcDEF1234567890abcDEF1234567890",
    { gone: ["abcDEF123"], kinds: ["secret"] },
  ],
  ["stripe", "sk_live_51Hh2kLKcd93jdmc02ksl", { gone: ["51Hh2k"], kinds: ["secret"] }],
  [
    "github",
    "token ghp_aB3dE5gH7jK9mN1pQ3sT5vW7yZ9bD1fH3jK5",
    { gone: ["aB3dE5"], kinds: ["secret"] },
  ],
  ["aws", "AKIAIOSFODNN7EXAMPLE", { gone: ["IOSFODNN"], kinds: ["secret"] }],
  [
    "google key",
    "AIzaSyD-9tSrke72PouQMnMX-a7eZSW0jkFMBWY",
    { gone: ["SyD-9tSr"], kinds: ["secret"] },
  ],
  [
    "jwt",
    "Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abc123def456",
    { gone: ["eyJhbGci", "eyJzdWIi"], kinds: ["secret"] },
  ],
  [
    "private key",
    "-----BEGIN RSA PRIVATE KEY----- MIIEow",
    { gone: ["MIIEow"], kinds: ["secret"] },
  ],
  [
    "high-entropy token",
    "session=Zx81kQp02LmN7vB4tYc9RwA3eHs6",
    { gone: ["Zx81kQp02"], kinds: ["secret"] },
  ],
  ["hex hash", "d41d8cd98f00b204e9800998ecf8427e", { gone: ["d41d8cd9"], kinds: ["secret"] }],
  [
    "street address",
    "Ship to 221B Baker Street, London NW1 6XE",
    { gone: ["Baker Street", "NW1 6XE"], kinds: ["address"] },
  ],
  [
    "us address",
    "1600 Pennsylvania Avenue NW, Washington, DC 20500",
    { gone: ["Pennsylvania Avenue", "DC 20500"], kinds: ["address"] },
  ],
  ["po box", "PO Box 4471", { gone: ["4471"], kinds: ["address"] }],
  ["apt", "42 Ashgrove Lane, Apt 3", { gone: ["42 Ashgrove"], kinds: ["address"] }],
  [
    "task text",
    "Report the broken streetlight on Ashgrove Lane to Hollowmere Council",
    { same: true },
  ],
  ["invoice id", "Invoice 2087 sent to Corvid & Pike", { same: true }],
  ["pr number", "Add rate limiting to login endpoint #482", { same: true }],
  ["money", "Total $1,234,567.00 +8.9%", { same: true }],
  ["money row", "Q3 sales 2,206,110.00 1,998,450.25", { same: true }],
  ["date", "Due 2026-11-30 at 10:35", { same: true }],
  ["date slashes", "11/30/2026 12/01/2026", { same: true }],
  ["time range", "Mon 30 Nov 09:00 - 10:30 Team standup", { same: true }],
  ["file name", "Household budget 2027.xlsx - Excel", { same: true }],
  ["url", "https://github.com/shop-api/pull/482/files", { same: true }],
  ["code line", "expect(checkout.total).toBe(1999)", { same: true }],
  ["password heading", "Password is required", { same: true }],
  ["lesson", "Lesson 5: Standard deviation", { same: true }],
  ["form id", "Form DS-82 passport renewal", { same: true }],
  ["small numbers row", "1 2 3 4 5 6 7 8 9 10 11 12", { same: true }],
  ["year list", "2024 2025 2026", { same: true }],
  ["camelCase identifier", "handleCheckoutSubmitButtonClickEvent", { same: true }],
  ["MISS personal name", "Dear Ms. Okafor, thank you for the offer", { same: true }],
  ["MISS message body", "see you at the clinic on Friday, bring the test results", { same: true }],
  ["MISS address without number", "Flat above the bakery, Ashgrove Lane", { same: true }],
  ["MISS username / handle", "@priya-k requested your review", { same: true }],
  ["MISS balance", "Available balance $12,480.22", { same: true }],
  ["MISS card last four", "Visa ending in 4242", { same: true }],
  ["MISS date of birth", "Date of birth 04/12/1991", { same: true }],
  ["MISS short password with no label", "hunter2", { same: true }],
];

describe("redactText", () => {
  it("has every case from the experiment", () => {
    expect(CASES).toHaveLength(68);
  });

  it.each(CASES)("%s", (_name, input, expected) => {
    const out = redactText(input).text;
    for (const gone of expected.gone ?? []) expect(out).not.toContain(gone);
    for (const kind of expected.kinds ?? []) expect(out).toContain(`[REDACTED:${kind}]`);
    for (const keep of expected.keep ?? []) expect(out).toContain(keep);
    if (expected.same) expect(out).toBe(input);
  });

  it("counts what it removed, by kind", () => {
    expect(redactText("a@b.co and c@d.org, card 4242 4242 4242 4242").counts).toEqual({
      email: 2,
      card: 1,
    });
  });

  it("leaves an empty line alone", () => {
    expect(redactText("")).toEqual({ text: "", counts: {} });
  });
});

describe("the two wrong redactions the experiment saw", () => {
  it("keeps a lettered reference number readable instead of calling it a phone", () => {
    const input = "Application submitted. Application number: OPR-2026-4471982.";
    expect(redactText(input).text).toBe(input);
  });

  it("keeps an invoice row whose number and client read like a street address", () => {
    const input = "#2079 Marrow Lane Studio";
    expect(redactText(input).text).toBe(input);
  });

  it("still redacts a street address and a phone number beside them", () => {
    expect(redactText("Deliver to 2079 Marrow Lane").text).toContain("[REDACTED:address]");
    expect(redactText("Call 2026-447-1982").text).toContain("[REDACTED:phone]");
  });
});

describe("redactLines", () => {
  it("redacts a value in a separate box beside or under its field label", () => {
    const form = redactLines([
      { x: 100, y: 100, w: 80, h: 16, text: "Password" },
      { x: 100, y: 124, w: 120, h: 18, text: "hunter2!A" },
      { x: 100, y: 170, w: 40, h: 16, text: "CVV" },
      { x: 160, y: 170, w: 30, h: 16, text: "123" },
      { x: 100, y: 210, w: 100, h: 16, text: "Card number" },
      { x: 100, y: 232, w: 200, h: 18, text: "4242 4242 4242 4242" },
      { x: 100, y: 280, w: 120, h: 16, text: "New password" },
      { x: 100, y: 302, w: 260, h: 14, text: "Must be at least 8 characters long" },
      { x: 100, y: 400, w: 300, h: 30, text: "Pay electricity bill" },
    ]);
    const texts = form.lines.map((line) => line.text);
    expect(texts[1]).toBe("[REDACTED:password]");
    expect(texts[3]).toBe("[REDACTED:cvv]");
    expect(texts[5]).toBe("[REDACTED:card]");
    expect(texts[7]).toBe("Must be at least 8 characters long");
    expect(texts[8]).toBe("Pay electricity bill");
    expect(form.counts).toMatchObject({ password: 1, cvv: 1, card: 1 });
  });

  it("keeps each line's box", () => {
    const { lines } = redactLines([{ x: 1, y: 2, w: 3, h: 4, text: "to a@b.co" }]);
    expect(lines).toEqual([{ x: 1, y: 2, w: 3, h: 4, text: "to [REDACTED:email]" }]);
  });
});
