import { describe, expect, it } from "vitest";
import { redactLines, redactText } from "./redact";

/**
 * The redactor's checks, ported from the experiment that validated the cloud
 * reader (TECH-STACK 7.4): its single-line cases and one form whose labels and
 * values are separate boxes. Three of its 68 documented misses (a titled
 * name, a labelled balance, a date of birth) are caught now and moved to the
 * "more kinds" cases below. `gone` must not survive, `kinds` must appear as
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
  ["MISS message body", "see you at the clinic on Friday, bring the test results", { same: true }],
  ["MISS address without number", "Flat above the bakery, Ashgrove Lane", { same: true }],
  ["MISS username / handle", "@priya-k requested your review", { same: true }],
  ["MISS card last four", "Visa ending in 4242", { same: true }],
  ["MISS short password with no label", "hunter2", { same: true }],
];

describe("redactText", () => {
  it("has every case from the experiment", () => {
    expect(CASES).toHaveLength(65);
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

/** The kinds added after the experiment (PRD 8.2: redact as much as is reliable). */
const MORE: [name: string, input: string, expected: Expectation][] = [
  // names, where something marks them as names
  [
    "titled name",
    "Dear Ms. Okafor, thank you for the offer",
    { gone: ["Okafor"], kinds: ["name"], keep: ["Dear Ms.", "thank you for the offer"] },
  ],
  [
    "titled full name",
    "Appointment with Dr Amina Bello at 3pm",
    { gone: ["Amina", "Bello"], kinds: ["name"], keep: ["Appointment with Dr", "at 3pm"] },
  ],
  [
    "greeted name",
    "Hi Jordan, your order has shipped",
    { gone: ["Jordan"], kinds: ["name"], keep: ["your order has shipped"] },
  ],
  ["sign-off name", "Best regards, Priya Kapoor", { gone: ["Priya", "Kapoor"], kinds: ["name"] }],
  [
    "labelled name",
    "Full name: Jordan Morales",
    { gone: ["Jordan Morales"], kinds: ["name"], keep: ["Full name:"] },
  ],
  [
    "from header",
    "From: Adaeze Okafor  Subject: Offer",
    { gone: ["Adaeze"], kinds: ["name"], keep: ["Subject: Offer"] },
  ],
  ["account holder", "Account holder: T. Adeyemi", { gone: ["Adeyemi"], kinds: ["name"] }],
  // dates of birth
  [
    "date of birth",
    "Date of birth 04/12/1991",
    { gone: ["04/12/1991"], kinds: ["dob"], keep: ["Date of birth"] },
  ],
  ["dob iso", "DOB: 1991-12-04", { gone: ["1991-12-04"], kinds: ["dob"] }],
  [
    "born on",
    "Born on 4 December 1991 in Ibadan",
    { gone: ["4 December 1991"], kinds: ["dob"], keep: ["in Ibadan"] },
  ],
  // network addresses
  [
    "ipv4",
    "Signed in from 197.210.54.18 on Chrome",
    { gone: ["197.210.54.18"], kinds: ["ip"], keep: ["on Chrome"] },
  ],
  ["ipv4 with port", "ssh root@10.0.0.12:2222", { gone: ["10.0.0.12"] }],
  ["ipv6", "inet6 2001:0db8:85a3:0000:0000:8a2e:0370:7334", { gone: ["85a3"], kinds: ["ip"] }],
  ["mac", "ether a4:83:e7:2b:19:0c", { gone: ["a4:83:e7"], kinds: ["mac"] }],
  // the private part of a link
  [
    "link query",
    "mail.example.com/reset?token=abc123&email=jo@x.io",
    { gone: ["abc123", "jo@x.io"], keep: ["mail.example.com/reset?"] },
  ],
  [
    "link fragment",
    "https://mail.google.com/mail/u/0/#sent/QgrcJHsHq",
    { gone: ["QgrcJHsHq"], kinds: ["link"], keep: ["https://mail.google.com/mail/u/0/#"] },
  ],
  [
    "search query",
    "www.google.com/search?q=symptoms+of+anxiety",
    { gone: ["symptoms", "anxiety"], kinds: ["link"] },
  ],
  // crypto wallets
  [
    "eth wallet",
    "Send to 0x52908400098527886E0F7030069857D2E4169EE7",
    { gone: ["52908400"], kinds: ["wallet"] },
  ],
  [
    "btc wallet",
    "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq",
    { gone: ["qar0srrr7"], kinds: ["wallet"] },
  ],
  [
    "btc legacy wallet",
    "Deposit address 1BoatSLRHtKNngkdXEeobR76b53LETtpyT",
    { gone: ["BoatSLRH"], kinds: ["wallet"] },
  ],
  // national and tax identifiers
  [
    "uk national insurance",
    "NI number QQ 12 34 56 C",
    { gone: ["12 34 56"], kinds: ["id-number"] },
  ],
  ["uk nino solid", "AB123456C", { gone: ["123456"], kinds: ["id-number"] }],
  ["us ein", "EIN 12-3456789", { gone: ["3456789"], kinds: ["id-number"] }],
  ["nigerian nin", "NIN: 12345678901", { gone: ["12345678901"] }],
  ["nigerian bvn", "BVN 22123456789", { gone: ["22123456789"] }],
  ["bare eleven digits", "22123456789", { gone: ["22123456789"], kinds: ["number"] }],
  ["vat number", "VAT GB123456789", { gone: ["123456789"], kinds: ["id-number"] }],
  ["vat reg", "VAT Reg No: 123 4567 89", { gone: ["4567"], kinds: ["id-number"] }],
  ["tax id", "Tax ID: 98-7654321", { gone: ["7654321"], kinds: ["id-number"] }],
  [
    "driving licence",
    "Driving licence MORGA657054SM9IJ",
    { gone: ["657054"], kinds: ["id-number"] },
  ],
  // money beside a label that makes it private
  [
    "balance",
    "Available balance $12,480.22",
    { gone: ["12,480.22"], kinds: ["amount"], keep: ["Available balance"] },
  ],
  [
    "salary",
    "Salary: ₦450,000 per month",
    { gone: ["450,000"], kinds: ["amount"], keep: ["per month"] },
  ],
  ["net pay", "Net pay £2,310.55", { gone: ["2,310.55"], kinds: ["amount"] }],
  ["negative balance", "Overdraft -$642.18", { gone: ["642.18"], kinds: ["amount"] }],

  // licence plates
  [
    "nigerian plate",
    "Parked car KJA-123-AB outside",
    { gone: ["KJA-123-AB"], kinds: ["plate"], keep: ["Parked car", "outside"] },
  ],
  ["nigerian plate, spaced", "Plate: ABC 123 DE", { gone: ["ABC 123 DE"], kinds: ["plate"] }],
  [
    "uk plate",
    "Reg AB12 CDE taxed until May",
    { gone: ["AB12 CDE"], kinds: ["plate"], keep: ["taxed until May"] },
  ],

  // --- must stay readable ---
  ["a product code", "Model XPS-9320 laptop", { same: true }],
  ["a flight number", "Flight BA 2490 to Lagos", { same: true }],
  ["a course code", "MTH 201 Linear Algebra", { same: true }],
  ["price of the thing being bought", "Solid oak bookshelf £60", { same: true }],
  ["amount due on the bill", "Amount due: $84.20 · Due Dec 5, 2026", { same: true }],
  ["an ordinary date", "Statement date: Nov 18, 2026", { same: true }],
  ["a version number", "Chrome version 158.0.7204.93", { same: true }],
  ["a short version", "Node v26.13.0 installed", { same: true }],
  ["a time", "Meeting 10:35:20 to 11:00:00", { same: true }],
  ["a link with no private part", "https://github.com/shop-api/pull/482/files", { same: true }],
  ["an issue reference", "Fixes #482 in checkout", { same: true }],
  ["a greeting to nobody", "Hi there, welcome back", { same: true }],
  ["a greeting to a group", "Dear Team, the build is green", { same: true }],
  ["a thank-you with no name", "Thanks for the update.", { same: true }],
  ["a capitalised product after a label", "To: the whole class", { same: true }],
  ["a title with no name", "Ask your Dr. about side effects", { same: true }],
  ["an app name", "Open Northfield Bank", { same: true }],
  ["a heading with a colon", "Name: required", { same: true }],
  ["a sentence with a capital", "Hello World", { same: true }],

  // --- still not caught: documented, so a later fix shows up here ---
  ["MISS name in running text", "Lunch with Adaeze Okafor on Friday", { same: true }],
  ["MISS amount with no label", "Transferred $3,218.44 yesterday", { same: true }],

  ["MISS date of birth with no label", "04/12/1991", { same: true }],
];

describe("the kinds added after the experiment", () => {
  it.each(MORE)("%s", (_name, input, expected) => {
    const out = redactText(input).text;
    for (const gone of expected.gone ?? []) expect(out).not.toContain(gone);
    for (const kind of expected.kinds ?? []) expect(out).toContain(`[REDACTED:${kind}]`);
    for (const keep of expected.keep ?? []) expect(out).toContain(keep);
    if (expected.same) expect(out).toBe(input);
  });
});

describe("names the task is about", () => {
  it("keeps a name the goal or a key name carries", () => {
    const keep = ["Email Ms. Okafor to accept the internship offer", "Brightline Partners"];
    expect(redactText("Dear Ms. Okafor,", { keep }).text).toBe("Dear Ms. Okafor,");
    expect(redactText("To: Adaeze Okafor", { keep }).text).toBe("To: Adaeze Okafor");
    expect(redactText("From: Jordan Morales", { keep }).text).toBe("From: [REDACTED:name]");
  });

  it("spares names only: everything else in the goal is still redacted on screen", () => {
    const keep = ["Email jo@x.io about card 4242 4242 4242 4242"];
    const out = redactText("To jo@x.io, card 4242 4242 4242 4242", { keep }).text;
    expect(out).toBe("To [REDACTED:email], card [REDACTED:card]");
  });

  it("passes the goal and key names through redactLines", () => {
    const { lines } = redactLines(
      [{ x: 0, y: 0, w: 1, h: 1, text: "Hi Fenna, still available?" }],
      {
        keep: ["Message Fenna Ashdown about the oak bookshelf"],
      },
    );
    expect(lines[0]?.text).toBe("Hi Fenna, still available?");
  });
});
