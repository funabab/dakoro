import { enterAsGuest, expect, skipToWatching, startSession, test } from "./support/app";
import {
  listIds,
  readCollection,
  seedDailySessions,
  seedSession,
  writeRecord,
} from "./support/firestore";

/**
 * The dashboard's numbers, the activity log, and achievements (PRD 9.3,
 * 9.12-9.14), over records in the Firestore emulator.
 */

const MINUTE = 60_000;
const DAY = 86_400_000;
/**
 * The confetti library's own file: `confetti.module-<hash>.js` in a build,
 * the pre-bundled `canvas-confetti` in the dev server. The app's small
 * wrapper around it is part of the page and is not what this matches.
 */
const CONFETTI_LIBRARY = /confetti\.module|canvas-confetti/;

test.describe("@progress the dashboard", () => {
  test("shows the streak, the check-in graph, recent activity and Again from real sessions", async ({
    page,
  }) => {
    const uid = await enterAsGuest(page);
    // A first visit is honest about having nothing yet.
    await expect(page.getByText("Your first square is waiting")).toBeVisible();
    await expect(page.getByText("Nothing here yet")).toBeVisible();
    await expect(page.getByText("No routines yet")).toBeVisible();

    await seedDailySessions(uid, 3, "Finish lesson 4");
    await seedSession(uid, {
      id: "offline-1",
      goal: "Practise guitar",
      place: "offline",
      minutes: 15,
      endedAt: Date.now() - 5 * MINUTE,
      completionSource: "user",
      verdict: null,
    });
    await page.reload();

    await expect(page.getByRole("button", { name: /3 day streak/ })).toBeVisible();
    await expect(page.getByText("Today's done. See you tomorrow.")).toBeVisible();
    await expect(page.getByRole("img", { name: /4 completed sessions on 3 days/ })).toBeVisible();
    // Recent activity is the newest of the log: the awards this open just
    // earned sit above the sessions, and the card links to the rest.
    const recent = page.locator(".dash-list");
    await expect(recent.getByText(/^Earned /).first()).toBeVisible();
    await expect(recent.getByRole("listitem")).toHaveCount(5);

    // Again offers each goal once, and picking one fills the composer.
    const again = page.getByRole("list", { name: "Do again" });
    await expect(again.getByRole("button")).toHaveCount(2);
    await again.getByRole("button", { name: /Again: Practise guitar, 15 minutes/ }).click();
    await expect(
      page.getByRole("textbox", { name: "What are you trying to get done?" }),
    ).toHaveValue("Practise guitar");
    await expect(page.getByRole("button", { name: "Where: Offline" })).toBeVisible();
    await expect(page.getByRole("button", { name: "How long: 15 minutes" })).toBeVisible();

    // Opening the app checked for awards: three days in a row is On a Roll.
    await expect(page.locator(".award-moment")).toBeVisible();
    expect(await listIds(`users/${uid}/awards`)).toEqual(
      expect.arrayContaining(["first-anchor", "on-a-roll"]),
    );
  });

  test("awards earned outside a session are celebrated once: card, carousel, then Achievements", async ({
    page,
  }) => {
    const uid = await enterAsGuest(page);
    await seedDailySessions(uid, 3);
    const chunks: string[] = [];
    page.on("request", (request) => {
      if (CONFETTI_LIBRARY.test(request.url())) chunks.push(request.url());
    });
    await page.reload();

    const card = page.getByRole("status", { name: "New awards" });
    await expect(card).toBeVisible();
    // The confetti library is not part of any page's first download.
    expect(chunks).toEqual([]);

    await page.getByRole("button", { name: /See the new awards?/ }).click();
    const dialog = page.getByRole("dialog", { name: "New awards" });
    await expect(dialog.getByText(/^1 of \d+$/)).toBeVisible();
    // It is fetched now, for the one burst behind the dialog.
    await expect.poll(() => chunks.length).toBeGreaterThan(0);

    // Step to the last award, then Done.
    const count = Number((await dialog.getByText(/^1 of \d+$/).innerText()).split(" of ")[1]);
    for (let step = 1; step < count; step += 1) {
      await dialog.getByRole("button", { name: /Next/ }).click();
    }
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(page).toHaveURL(/\/app\/achievements\?fresh=/);
    await expect(page.getByText("New").first()).toBeVisible();

    // Seen means seen: the dashboard does not celebrate them again.
    await page.getByRole("link", { name: "Dashboard", exact: true }).click();
    await expect(page.getByRole("heading", { name: "What are we getting done?" })).toBeVisible();
    // The link carries nothing over from the page it was pressed on.
    await expect(page).toHaveURL(/\/app\/dashboard$/);
    await expect(page.getByRole("status", { name: "New awards" })).toHaveCount(0);
    // So "New" was said once: going back to Achievements does not say it again.
    await page.getByRole("link", { name: "Achievements", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Achievements", level: 1 })).toBeVisible();
    await expect(page).toHaveURL(/\/app\/achievements$/);
    await expect(page.getByText("New", { exact: true })).toHaveCount(0);
    await expect
      .poll(async () =>
        (await readCollection(`users/${uid}/awards`)).filter(
          (award) => award.earnedAt !== null && award.seenAt === null,
        ),
      )
      .toEqual([]);
  });
});

test.describe("@progress two tabs", () => {
  test("only one tab celebrates an award, and seeing it there settles it everywhere", async ({
    page,
    context,
  }) => {
    const uid = await enterAsGuest(page);
    await seedDailySessions(uid, 3);
    await page.reload();
    // This tab's dashboard has the card: the celebration is its to show.
    const card = page.getByRole("status", { name: "New awards" });
    await expect(card).toBeVisible();

    // A second tab of the same account shows the same dashboard, without it.
    const other = await context.newPage();
    await other.goto("/app/dashboard");
    await expect(other.getByRole("button", { name: /3 day streak/ })).toBeVisible();
    await expect(other.locator(".dash-waiting")).toHaveCount(0);
    await expect(other.getByRole("status", { name: "New awards" })).toHaveCount(0);
    // Reading again does not change who holds it.
    await other.reload();
    await expect(other.getByRole("button", { name: /3 day streak/ })).toBeVisible();
    await expect(other.locator(".dash-waiting")).toHaveCount(0);
    await expect(other.getByRole("status", { name: "New awards" })).toHaveCount(0);
    await expect(card).toBeVisible();

    // Dismissed in the first tab, the awards are seen for good.
    await card.getByRole("button", { name: /Dismiss/ }).click();
    await expect
      .poll(async () =>
        (await readCollection(`users/${uid}/awards`)).filter(
          (award) => award.earnedAt !== null && award.seenAt === null,
        ),
      )
      .toEqual([]);
    await other.reload();
    await expect(other.getByRole("button", { name: /3 day streak/ })).toBeVisible();
    await expect(other.getByRole("status", { name: "New awards" })).toHaveCount(0);
  });
});

test.describe("@progress reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("shows the awards with no confetti at all", async ({ page }) => {
    const uid = await enterAsGuest(page);
    await seedDailySessions(uid, 3);
    const chunks: string[] = [];
    page.on("request", (request) => {
      if (CONFETTI_LIBRARY.test(request.url())) chunks.push(request.url());
    });
    await page.reload();
    await page.getByRole("button", { name: /See the new awards?/ }).click();
    await expect(page.getByRole("dialog", { name: "New awards" })).toBeVisible();
    await expect(page.locator("canvas.award-confetti")).toHaveCount(0);
    expect(chunks).toEqual([]);
  });
});

test.describe("@progress the activity log", () => {
  test("groups by day, filters by kind, and opens a session's record", async ({ page }) => {
    const uid = await enterAsGuest(page);
    await seedSession(uid, {
      id: "today-1",
      goal: "Draft the cover letter",
      endedAt: Date.now() - 20 * MINUTE,
      summary: "Wrote two paragraphs, with one short detour.",
    });
    await seedSession(uid, {
      id: "yesterday-1",
      goal: "Edit the podcast intro",
      endedAt: Date.now() - DAY,
      outcome: "not-completed",
      verdict: "not-done",
      summary: "The editor was open, but mostly idle.",
    });
    await writeRecord(`users/${uid}/activity/created-thesis`, {
      kind: "routine-created",
      at: new Date(Date.now() - DAY - MINUTE),
      routineId: "thesis",
      routineName: "Thesis writing",
      occurrenceId: null,
      occurrenceAt: null,
    });

    await page.getByRole("link", { name: "Activity", exact: true }).click();
    await expect(page.getByRole("heading", { name: /Today/ })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Yesterday/ })).toBeVisible();
    await expect(page.getByText("Completed “Draft the cover letter”")).toBeVisible();
    await expect(page.getByText("Didn't finish “Edit the podcast intro”")).toBeVisible();

    await page.getByRole("radio", { name: "Routines" }).click();
    await expect(page.getByText("Created the routine Thesis writing")).toBeVisible();
    await expect(page.getByText("Completed “Draft the cover letter”")).toHaveCount(0);
    await page.getByRole("radio", { name: "All" }).click();

    // A session row opens its record: the stored facts, never the plan.
    await page.getByText("Completed “Draft the cover letter”").click();
    const record = page.getByRole("dialog");
    await expect(record).toContainText("Draft the cover letter");
    await expect(record).toContainText("Wrote two paragraphs, with one short detour.");
    await expect(record).toContainText("Buddy saw you finish");
  });
});

test.describe("@progress achievements", () => {
  test("shows all 28, what is earned and what each needs", async ({ page }) => {
    const uid = await enterAsGuest(page);
    await seedDailySessions(uid, 3);
    await page.reload();
    await expect(page.locator(".award-moment")).toBeVisible();

    await page.getByRole("link", { name: "Achievements", exact: true }).click();
    await expect(page.locator(".ach-tile")).toHaveCount(28);
    await expect(page.getByText(/of 28 earned/)).toBeVisible();

    // Earned: First Anchor, with the day it was earned.
    await page.getByRole("button", { name: /First Anchor/ }).click();
    await expect(page.getByRole("dialog")).toContainText("Complete your first session.");
    await expect(page.getByRole("dialog")).toContainText(/Earned/);
    await page.keyboard.press("Escape");

    // Locked: greyed, with the progress towards it.
    await page.getByRole("button", { name: /Anchored, Not earned yet, 3 of 5 sessions/ }).click();
    await expect(page.getByRole("dialog")).toContainText("3 of 5 sessions");
  });

  test("a session's awards are celebrated at its end, and not again on the dashboard", async ({
    page,
    judge,
  }) => {
    judge.verdict = "done";
    const uid = await enterAsGuest(page);
    await startSession(page, { goal: "Finish lesson 5" });
    await skipToWatching(page);
    await page.getByRole("button", { name: "End" }).click();
    await expect(page.getByRole("img", { name: "Completed" })).toBeVisible();
    await page.getByRole("button", { name: "Done" }).click();

    // No award is shown while a session is active; this is after Buddy's
    // end message (PRD 9.14).
    await expect(page.getByRole("list", { name: "1 new award" })).toContainText("Meet Buddy");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Not now" }).click();
    await expect(page).toHaveURL(/\/app\/dashboard/);

    // The moment was the sighting, so the dashboard has no card for it, and
    // the award is in the log and on the shelf.
    await expect(page.getByRole("heading", { name: "What are we getting done?" })).toBeVisible();
    await expect(page.getByRole("status", { name: "New awards" })).toHaveCount(0);
    expect(await listIds(`users/${uid}/awards`)).toContain("meet-buddy");
    await expect(page.locator(".dash-list").getByText("Earned Meet Buddy")).toBeVisible();

    // Achievements points the session's award out as New, once.
    await page.getByRole("link", { name: "Achievements", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Achievements", level: 1 })).toBeVisible();
    await expect(page.getByText("New", { exact: true }).first()).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: "Achievements", level: 1 })).toBeVisible();
    await expect(page.getByText("New", { exact: true })).toHaveCount(0);
  });
});
