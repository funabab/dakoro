import { expect, type Page, test } from "@playwright/test";
import { writeBuddyProfile } from "./emulators";
import { type SeedDocument, seedDocuments, signedInUid, writeTimeZone } from "./progress-seed";

/**
 * The Activity and Achievements screens against the Firestore emulator: a
 * guest with a real log, sessions and awards, then the approved states. The
 * fixtures are written with the owner token after sign-in, so each test gets
 * its own account and cannot see another spec's data.
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

type Outcome = "completed" | "not-completed" | "interrupted" | "technical-issue";
type Mode = "relaxed" | "focused" | "locked-in";
type Tier = "bronze" | "silver" | "gold" | "diamond";

const OUTCOME_KIND = {
  completed: "session-completed",
  "not-completed": "session-not-completed",
  interrupted: "session-interrupted",
  "technical-issue": "session-technical-issue",
} as const;

interface SeedSession {
  id: string;
  goal: string;
  outcome: Outcome;
  place: "on-screen" | "offline";
  mode: Mode | null;
  durationMinutes: number;
  extensionsMinutes: number[];
  startedAt: Date;
  endedAt: Date;
  verdict: "done" | "not-done" | "unclear" | null;
  summary: string | null;
  completionSource: "buddy" | "user" | null;
  technicalIssue: string | null;
}

function utcToday() {
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
}

const TODAY = utcToday();

/** A server time on `dayOffset` days from today, at the given UTC clock time. */
function at(dayOffset: number, hour: number, minute = 0) {
  return new Date(TODAY + dayOffset * DAY + hour * HOUR + minute * MINUTE);
}

/** The day the awards and activity rows show for that offset, e.g. "4 Aug 2026". */
function dayLabel(dayOffset: number) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(at(dayOffset, 0));
}

function sessionDocument(session: SeedSession): SeedDocument {
  return {
    collection: "sessions",
    id: session.id,
    data: {
      id: session.id,
      goal: session.goal,
      keyNames: [],
      place: session.place,
      mode: session.mode,
      durationMinutes: session.durationMinutes,
      routineOccurrenceId: null,
      planGiven: false,
      status: "finished",
      startedAt: session.startedAt,
      heartbeatAt: session.endedAt,
      endedAt: session.endedAt,
      outcome: session.outcome,
      verdict: session.verdict,
      summary: session.summary,
      completionSource: session.completionSource,
      extensionsMinutes: session.extensionsMinutes,
      workedMinutes:
        session.durationMinutes + session.extensionsMinutes.reduce((sum, n) => sum + n, 0),
      offTaskNudges: 0,
      idleNudges: 0,
      technicalIssue: session.technicalIssue,
    },
  };
}

function sessionActivity(session: SeedSession): SeedDocument {
  return {
    collection: "activity",
    id: `session-${session.id}`,
    data: {
      kind: OUTCOME_KIND[session.outcome],
      at: session.endedAt,
      sessionId: session.id,
      outcome: session.outcome,
      place: session.place,
      mode: session.mode,
      minutes: session.durationMinutes + session.extensionsMinutes.reduce((sum, n) => sum + n, 0),
      completionSource: session.completionSource,
      verdict: session.verdict,
      planGiven: false,
      offTaskNudges: 0,
      idleNudges: 0,
      extensionsCount: session.extensionsMinutes.length,
      startedAt: session.startedAt,
      routineId: null,
      routineOccurrenceId: null,
      issue: session.outcome === "technical-issue" ? session.technicalIssue : null,
    },
  };
}

function completedSession(index: number): SeedSession {
  const day = -1 - Math.floor(index / 3);
  const hour = 9 + (index % 3) * 3;
  const startedAt = at(day, hour, 5);
  const durationMinutes = 25 + (index % 2) * 20;
  return {
    id: `session-regular-${index}`,
    goal: `Focus task ${index + 1}`,
    outcome: "completed",
    place: index % 5 === 0 ? "offline" : "on-screen",
    mode: index % 5 === 0 ? null : index % 3 === 0 ? "locked-in" : "focused",
    durationMinutes,
    extensionsMinutes: [],
    startedAt,
    endedAt: new Date(startedAt.getTime() + durationMinutes * MINUTE),
    verdict: index % 5 === 0 ? null : "done",
    summary: null,
    completionSource: index % 2 === 0 ? "buddy" : "user",
    technicalIssue: null,
  };
}

function seedData(): SeedDocument[] {
  const extended: SeedSession = {
    id: "session-cover-letter",
    goal: "Draft the cover letter for the design role, then proofread it once out loud",
    outcome: "completed",
    place: "on-screen",
    mode: "focused",
    durationMinutes: 25,
    extensionsMinutes: [10],
    startedAt: at(0, 16, 17),
    endedAt: at(0, 16, 52),
    verdict: "done",
    summary:
      "Wrote the letter in the document, then read it through from the top. Two short detours to the job advert.",
    completionSource: "buddy",
    technicalIssue: null,
  };
  const interrupted: SeedSession = {
    id: "session-read-methods",
    goal: "Read chapter 5 of the methods book",
    outcome: "interrupted",
    place: "on-screen",
    mode: "relaxed",
    durationMinutes: 30,
    extensionsMinutes: [],
    startedAt: at(0, 9, 16),
    endedAt: at(0, 9, 46),
    verdict: null,
    summary: null,
    completionSource: null,
    technicalIssue: null,
  };
  const technical: SeedSession = {
    id: "session-podcast",
    goal: "Edit the podcast intro",
    outcome: "technical-issue",
    place: "on-screen",
    mode: "focused",
    durationMinutes: 15,
    extensionsMinutes: [],
    startedAt: at(0, 12, 54),
    endedAt: at(0, 13, 2),
    verdict: null,
    summary: null,
    completionSource: null,
    technicalIssue: "Buddy's AI stopped responding and couldn't be restarted.",
  };
  const notCompleted: SeedSession = {
    id: "session-thesis",
    goal: "Thesis chapter 3",
    outcome: "not-completed",
    place: "on-screen",
    mode: "locked-in",
    durationMinutes: 45,
    extensionsMinutes: [],
    startedAt: at(-1, 14, 50),
    endedAt: at(-1, 15, 35),
    verdict: "not-done",
    summary: "The chapter pages were open, but most of the time went to the references.",
    completionSource: null,
    technicalIssue: null,
  };
  const regular = Array.from({ length: 41 }, (_, index) => completedSession(index));
  const sessions = [extended, interrupted, technical, notCompleted, ...regular];

  const documents: SeedDocument[] = [];
  for (const session of sessions) {
    documents.push(sessionDocument(session), sessionActivity(session));
  }
  documents.push({
    collection: "activity",
    id: "extension-cover-letter",
    data: {
      kind: "session-extended",
      at: at(0, 16, 42),
      sessionId: extended.id,
      minutes: 10,
    },
  });

  // Routine entries: one of each kind, near the top of the log.
  documents.push(
    {
      collection: "activity",
      id: "routine-created-thesis",
      data: {
        kind: "routine-created",
        at: at(0, 8, 15),
        routineId: "routine-thesis",
        routineName: "Thesis writing",
        occurrenceId: null,
        occurrenceAt: null,
      },
    },
    {
      collection: "activity",
      id: "routine-missed-reading",
      data: {
        kind: "routine-missed",
        at: at(-1, 7, 10),
        routineId: "routine-reading",
        routineName: "Morning reading",
        occurrenceId: "routine-reading_occurrence",
        occurrenceAt: at(-1, 7, 0),
      },
    },
    {
      collection: "activity",
      id: "routine-skipped-desk",
      data: {
        kind: "routine-skipped",
        at: at(-2, 21, 12),
        routineId: "routine-desk",
        routineName: "Desk tidy",
        occurrenceId: "routine-desk_occurrence",
        occurrenceAt: at(-2, 21, 0),
      },
    },
  );

  // Awards: three earned, one locked counted.
  const awards: { id: string; tier: Tier | null; progress: number; earned: Date | null }[] = [
    { id: "first-anchor", tier: null, progress: 1, earned: at(-118, 9, 0) },
    { id: "anchored", tier: "gold", progress: 134, earned: at(-118, 9, 0) },
    { id: "on-a-roll", tier: "bronze", progress: 12, earned: at(-1, 9, 0) },
    { id: "locked-in", tier: null, progress: 3, earned: null },
  ];
  for (const award of awards) {
    documents.push({
      collection: "awards",
      id: award.id,
      data: {
        id: award.id,
        tier: award.tier,
        progress: award.progress,
        earnedAt: award.earned,
        seenAt: award.earned,
      },
    });
  }

  const awardEntries: {
    id: string;
    awardId: string;
    tier: Tier | null;
    change: "earned" | "upgraded";
    at: Date;
  }[] = [
    {
      id: "award-first-anchor",
      awardId: "first-anchor",
      tier: null,
      change: "earned",
      at: at(-118, 9, 0),
    },
    {
      id: "award-anchored-bronze",
      awardId: "anchored",
      tier: "bronze",
      change: "earned",
      at: at(-114, 9, 0),
    },
    {
      id: "award-anchored-silver",
      awardId: "anchored",
      tier: "silver",
      change: "upgraded",
      at: at(-93, 9, 0),
    },
    {
      id: "award-anchored-gold",
      awardId: "anchored",
      tier: "gold",
      change: "upgraded",
      at: at(-19, 9, 0),
    },
    {
      id: "award-on-a-roll",
      awardId: "on-a-roll",
      tier: "bronze",
      change: "earned",
      at: at(-1, 9, 0),
    },
  ];
  for (const entry of awardEntries) {
    documents.push({
      collection: "activity",
      id: entry.id,
      data: {
        kind: "award",
        at: entry.at,
        awardId: entry.awardId,
        tier: entry.tier,
        change: entry.change,
      },
    });
  }

  return documents;
}

/** The owner's alignment and layering rules for a tip inside a dialog. */
async function expectTip(page: Page, name: string) {
  // The pointer can sit where the last overlay's trigger was; the new trigger
  // may now be under it, and a hover that doesn't move is no hover.
  await page.mouse.move(0, 0);
  const trigger = page.getByRole("button", { name });
  await trigger.hover();
  const tip = page.locator(".tooltip:visible").last();
  await expect(tip).toBeVisible();
  // The real hit test catches a tip left inert or under its overlay.
  await expect
    .poll(async () =>
      tip.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        return Boolean(hit && element.contains(hit));
      }),
    )
    .toBe(true);
  const centreDelta = await trigger.evaluate((button) => {
    const row = button.closest(".info-line");
    const label = [...(row?.children ?? [])].find(
      (child) => child !== button && (child.textContent ?? "").trim() !== "",
    );
    const icon = button.querySelector("svg");
    if (!row || !label || !icon) return Number.NaN;
    const text = document.createRange();
    text.selectNodeContents(label);
    const line = text.getBoundingClientRect();
    const glyphs = icon.getBoundingClientRect();
    return Math.abs(line.top + line.height / 2 - (glyphs.top + glyphs.height / 2));
  });
  expect(centreDelta, `${name} icon is off centre`).toBeLessThanOrEqual(1);
  await page.keyboard.press("Escape");
}

/** Signs in as a guest with a finished Buddy setup and seeds this account. */
async function openSeeded(page: Page, path: string) {
  await page.goto("/app?fakeChecks=all-ok");
  await page.getByRole("button", { name: "Continue as guest" }).click();
  await expect(page.locator("#buddy-title")).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.locator("#dash-title")).toBeVisible();
  const uid = await signedInUid(page);
  await writeBuddyProfile(uid, "Tola");
  await writeTimeZone(uid, "UTC");
  await seedDocuments(uid, seedData());
  // The fake device checks live in the URL: a hard navigation without them
  // would run the real checks and land on "Gemini Nano can't run here".
  const separator = path.includes("?") ? "&" : "?";
  await page.goto(`${path}${separator}fakeChecks=all-ok`);
}

test("@progress activity groups by day, filters, pages without jumping and opens a record", async ({
  page,
}) => {
  await openSeeded(page, "/app/activity");

  await expect(page.locator("#act-title")).toContainText("Activity");
  await expect(page.getByRole("heading", { name: /Today/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Yesterday/ })).toBeVisible();
  await expect(page.getByRole("radio", { name: "All" })).toBeChecked();

  // The filter is a radio group; the arrow keys move it (a11y).
  await page.getByRole("radio", { name: "All" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Sessions" })).toBeChecked();
  await expect(page.getByText("You missed Morning reading")).toHaveCount(0);
  await page.getByRole("radio", { name: "Routines" }).click();
  await expect(page.getByText("You missed Morning reading")).toBeVisible();
  await expect(page.getByText("Created the routine Thesis writing")).toBeVisible();
  await expect(page.locator(".act-rows li", { hasText: "Completed “" })).toHaveCount(0);
  await page.getByRole("radio", { name: "Awards" }).click();
  await expect(page.getByText("Earned On a Roll")).toBeVisible();

  // Show earlier adds the rest below; the first row and the scroll do not move.
  await page.getByRole("radio", { name: "All" }).click();
  const rows = page.locator(".act-rows > li");
  await expect(rows).toHaveCount(40);
  const earlier = page.getByRole("button", { name: "Show earlier" });
  await earlier.scrollIntoViewIfNeeded();
  const before = await rows.first().boundingBox();
  if (!before) throw new Error("No first row");
  const scrollBefore = await page.evaluate(() => window.scrollY);
  await earlier.click();
  await expect(rows).toHaveCount(54);
  const after = await rows.first().boundingBox();
  expect(after?.y).toBeCloseTo(before.y, 0);
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);
  await expect(page.getByText(/That's everything since/)).toBeVisible();

  // A session's record: the goal, when, where, mode, the extension and the
  // verdict. Never the plan, what got in the way, or the nudge counts.
  await page.getByText(/Completed “Draft the cover letter/).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Draft the cover letter for the design role");
  await expect(dialog).toContainText("Today");
  await expect(dialog).toContainText("This device");
  await expect(dialog).toContainText("Focused");
  await expect(dialog).toContainText("35 min: 25 planned, 10 more");
  await expect(dialog).toContainText("Buddy's verdict");
  await expect(dialog).toContainText("Wrote the letter in the document");
  await expect(dialog).not.toContainText(/got in the way/i);
  await expect(dialog).not.toContainText(/nudge/i);
  await expect(dialog).not.toContainText(/\bplan\b/);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole("button", { name: /Completed “Draft the cover letter/ }),
  ).toBeFocused();

  // A technical issue says what went wrong.
  await page.getByText(/Technical issue in “Edit the podcast intro”/).click();
  await expect(page.getByRole("dialog")).toContainText("What went wrong");
  await expect(page.getByRole("dialog")).toContainText("stopped responding");
  await page.keyboard.press("Escape");

  // An award row is a link into Achievements with that award open.
  await page.getByText("Earned On a Roll").click();
  await expect(page).toHaveURL(/\/app\/achievements\?award=on-a-roll/);
  await expect(page.getByRole("dialog")).toContainText("On a Roll");
  await expect(page.getByRole("dialog")).toContainText("Bronze");
});

test("@progress achievements shows the shelf, the ladder and the New chips", async ({ page }) => {
  await openSeeded(page, "/app/achievements");

  await expect(page.getByRole("heading", { level: 1 })).toContainText("Achievements");
  await expect(page.locator(".ach-tile")).toHaveCount(28);
  await expect(page.getByText(/of 28 earned/)).toContainText("3 of 28 earned");

  // The real badge art loads, and a locked award wears the grey look.
  const image = page.locator(".ach-tile .award-art img").first();
  await expect(image).toHaveJSProperty("complete", true);
  // naturalWidth is density-corrected by the 88px `sizes`; a loaded image is
  // all the test needs to prove the manifest points at real files.
  expect(
    await image.evaluate((element) => (element as HTMLImageElement).naturalWidth),
  ).toBeGreaterThan(0);

  const anchored = page.getByRole("button", { name: /Anchored, Gold, 134 of 500 sessions/ });
  await expect(anchored).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Locked In, Not earned yet, 3 of 5 sessions/ }),
  ).toBeVisible();
  await expect(page.getByText("3 of 5 sessions")).toBeVisible();

  await anchored.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Anchored");
  await expect(dialog).toContainText("Complete sessions.");
  for (const text of [
    "Bronze",
    "Silver",
    "Gold",
    "Diamond",
    "5 sessions",
    "500 sessions",
    "366 more",
  ]) {
    await expect(dialog).toContainText(text);
  }
  await expect(dialog).toContainText(dayLabel(-114));
  await expect(dialog).toContainText(dayLabel(-93));
  await expect(dialog).toContainText(dayLabel(-19));
  await expect(dialog.locator(".award-art[data-locked]")).toHaveCount(1);
  await page.keyboard.press("Escape");

  // A one-off award shows the day it was earned.
  await page.getByRole("button", { name: /First Anchor/ }).click();
  await expect(page.getByRole("dialog")).toContainText(`Earned ${dayLabel(-118)}`);
  await page.keyboard.press("Escape");

  // A locked award still explains what is left.
  await page.getByRole("button", { name: /Locked In, Not earned yet/ }).click();
  await expect(page.getByRole("dialog")).toContainText("3 of 5 sessions");
  await expect(page.getByRole("dialog")).toContainText("Complete sessions in Locked in mode.");
  await page.keyboard.press("Escape");

  // After the celebration, the route marks the awards that just arrived.
  await page.goto("/app/achievements?fresh=on-a-roll,anchored&fakeChecks=all-ok");
  await expect(page.getByRole("button", { name: /^New, On a Roll/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^New, Anchored/ })).toBeVisible();
  await expect(page.getByText("New")).toHaveCount(2);
});

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const) {
  test(`@progress both screens fit and work at ${viewport.width}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openSeeded(page, "/app/activity");
    await expect(page.locator("#act-title")).toBeVisible();

    // Nothing spills sideways once layout settles; the filter and the
    // record work at both widths.
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(viewport.width + 1);
    await page.getByRole("radio", { name: "Sessions" }).click();
    await page.getByText(/Completed “Draft the cover letter/).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("35 min: 25 planned, 10 more");
    await expectTip(page, "About Buddy's verdict");
    await page.keyboard.press("Escape");

    await page.goto("/app/achievements?fakeChecks=all-ok");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Achievements");
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(viewport.width + 1);
    await expect(page.locator(".ach-tile")).toHaveCount(28);
    await page.getByRole("button", { name: /Anchored, Gold/ }).click();
    await expect(page.getByRole("dialog")).toContainText("134 of 500 sessions");
    await expect(page.getByRole("dialog")).toContainText("366 more");
    await expectTip(page, "About Tiers");
  });
}
