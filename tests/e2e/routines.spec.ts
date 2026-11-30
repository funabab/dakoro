import { readFile } from "node:fs/promises";
import type { Locator } from "@playwright/test";
import { enterAsGuest, expect, test } from "./support/app";
import { listIds, readCollection, seedRoutine, thisMinute } from "./support/firestore";

/**
 * Routines (PRD 9.11): creating and editing, the calendar file, skipping,
 * joining inside the join window, and what the app records when an
 * occurrence was missed while it was closed.
 */

const MINUTE = 60_000;
const DAY = 86_400_000;

/**
 * A HeroUI NumberField commits on its own keys, not on `fill`: Playwright's
 * fill only writes the input's value. Type the digits and leave the field.
 */
async function typeNumber(field: Locator, value: string) {
  await field.click();
  await field.press("ControlOrMeta+a");
  await field.pressSequentially(value);
  await field.press("Tab");
}

test.describe("@routines creating and changing routines", () => {
  test("create a daily and a custom repeat, get the calendar file, edit, skip and delete", async ({
    page,
  }) => {
    const uid = await enterAsGuest(page);
    await page.getByRole("link", { name: "Routines" }).click();
    await expect(page.getByRole("heading", { name: "No routines yet" })).toBeVisible();

    // A daily routine: the name is made from the goal when left empty.
    await page.getByRole("button", { name: "New routine" }).click();
    const first = page.getByRole("dialog", { name: "New routine" });
    await first.getByRole("textbox", { name: "Goal" }).fill("Read one chapter");
    await expect(first.getByRole("textbox", { name: "Name" })).toHaveAttribute(
      "placeholder",
      "Read one chapter",
    );
    await first.getByRole("button", { name: "Create routine" }).click();
    const created = page.getByRole("dialog", { name: "Read one chapter" });
    await expect(created.getByRole("button", { name: "Google Calendar" })).toBeVisible();
    await created.getByRole("button", { name: "Done" }).click();
    await expect(page.getByRole("button", { name: "More for Read one chapter" })).toBeVisible();

    // Every 2 weeks on Monday and Thursday, 12 times.
    await page.getByRole("button", { name: "New routine" }).click();
    const custom = page.getByRole("dialog", { name: "New routine" });
    await custom.getByRole("textbox", { name: "Goal" }).fill("Guitar practice");
    await custom.getByRole("radio", { name: "Weekly" }).click();
    await typeNumber(custom.getByRole("textbox", { name: "Every how many weeks" }), "2");
    await custom.getByLabel("Monday", { exact: true }).click();
    await custom.getByLabel("Thursday", { exact: true }).click();
    await custom.getByRole("radio", { name: "After" }).click();
    await typeNumber(custom.getByRole("textbox", { name: "How many times" }), "12");
    await expect(
      custom.getByText("Every 2 weeks on Monday and Thursday at 07:00, 12 times"),
    ).toBeVisible();
    await custom.getByRole("button", { name: "Create routine" }).click();
    await page
      .getByRole("dialog", { name: "Guitar practice" })
      .getByRole("button", { name: "Done" })
      .click();

    // The calendar file carries the same rule, the zone and a reminder.
    await page.getByRole("button", { name: "More for Guitar practice" }).click();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("menuitem", { name: "Calendar file" }).click(),
    ]);
    expect(download.suggestedFilename()).toBe("Guitar-practice.ics");
    const file = await download.path();
    const ics = await readFile(file, "utf8");
    expect(ics).toContain("RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH;COUNT=12");
    expect(ics).toMatch(/DTSTART;TZID=Africa\/Lagos:\d{8}T070000/);
    expect(ics).toContain("BEGIN:VTIMEZONE");
    expect(ics).toContain("TRIGGER:PT0S");

    // Editing applies from the next occurrence.
    await page.getByRole("button", { name: "More for Guitar practice" }).click();
    await page.getByRole("menuitem", { name: "Edit" }).click();
    const edit = page.getByRole("dialog", { name: "Edit routine" });
    await expect(edit.getByText("Changes apply from the next occurrence.")).toBeVisible();
    await edit.getByRole("textbox", { name: "Name" }).fill("Guitar");
    await edit.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("button", { name: "More for Guitar" })).toBeVisible();

    // Skipping the next occurrence, which hasn't started.
    await page.getByRole("button", { name: "More for Guitar" }).click();
    await page.getByRole("menuitem", { name: /^Skip / }).click();
    await expect(page.getByText(/^Skipped /)).toBeVisible();

    // Deleting asks first, and is a soft delete.
    await page.getByRole("button", { name: "More for Guitar" }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    const confirm = page.getByRole("alertdialog");
    await expect(confirm).toContainText("Its upcoming sessions go. Past activity and awards stay.");
    await confirm.getByRole("button", { name: "Delete routine" }).click();
    await expect(page.getByRole("button", { name: "More for Guitar" })).toHaveCount(0);

    // Everything that happened is in the activity log (PRD 9.12).
    const kinds = (await readCollection(`users/${uid}/activity`)).map((entry) => entry.kind);
    expect(kinds).toEqual(
      expect.arrayContaining([
        "routine-created",
        "routine-changed",
        "routine-skipped",
        "routine-deleted",
      ]),
    );
    // The deleted routine's record is kept.
    expect(await listIds(`users/${uid}/routines`)).toHaveLength(2);

    // Creating a first routine is Creature of Habit (PRD B.2): earned outside
    // a session, so it is celebrated on the dashboard.
    await page.getByRole("link", { name: "Dashboard", exact: true }).click();
    await expect(page.locator(".award-moment")).toContainText("Creature of Habit");
  });
});

test.describe("@routines occurrences", () => {
  test("a due occurrence is joined from the dashboard with its saved setup", async ({ page }) => {
    const uid = await enterAsGuest(page);
    await seedRoutine(uid, {
      id: "reading",
      name: "Evening reading",
      goal: "Read one chapter of the novel",
      where: "offline",
      minutes: 25,
      firstStart: thisMinute(),
    });
    await page.reload();

    // In its join window: highlighted, with the minutes left and Join.
    await expect(page.getByText(/Now · \d+ min left/)).toBeVisible();
    await page.getByRole("button", { name: "Join Evening reading" }).click();

    // Straight to Buddy's intro, with the routine's own goal and setup.
    await expect(page).toHaveURL(/\/app\/session/);
    await expect(page.getByRole("heading", { name: "Evening reading" })).toBeVisible();
    await expect(page.getByText("Read one chapter of the novel")).toBeVisible();
    await expect(page.getByRole("list", { name: "This session" })).toContainText("Not watching");
    await expect(page.getByText(/What's your plan\?/)).toBeVisible();
  });

  test("an occurrence that hasn't started can be skipped from the dashboard, and never joined", async ({
    page,
  }) => {
    const uid = await enterAsGuest(page);
    await seedRoutine(uid, {
      id: "later",
      name: "Later today",
      firstStart: thisMinute() + 30 * MINUTE,
      createdAt: Date.now() - 60 * MINUTE,
    });
    await page.reload();

    const upcoming = page.getByRole("region", { name: /Upcoming sessions/ });
    await expect(upcoming.getByText("Later today")).toBeVisible();
    await expect(upcoming.getByRole("button", { name: /Join/ })).toHaveCount(0);
    await upcoming.getByRole("button", { name: /^Skip Later today/ }).click();

    // It leaves the list, and the skip is logged for that occurrence.
    await expect(upcoming.getByRole("button", { name: /^Skip Later today/ })).toHaveCount(0);
    await expect
      .poll(async () => (await readCollection(`users/${uid}/activity`)).map((entry) => entry.kind))
      .toContain("routine-skipped");
  });

  test("occurrences missed while the app was closed are logged when it opens", async ({ page }) => {
    const uid = await enterAsGuest(page);
    // A daily routine whose first three occurrences have come and gone.
    await seedRoutine(uid, {
      id: "morning",
      name: "Morning reading",
      firstStart: thisMinute() - 3 * DAY - 30 * MINUTE,
      createdAt: Date.now() - 4 * DAY,
    });
    await page.reload();
    await expect(page.getByRole("heading", { name: "What are we getting done?" })).toBeVisible();

    await expect
      .poll(async () =>
        (await readCollection(`users/${uid}/activity`)).filter(
          (entry) => entry.kind === "routine-missed",
        ),
      )
      .toHaveLength(4);

    // Each one is a row of the log, and opening the app again adds none.
    await page.getByRole("link", { name: "Activity", exact: true }).click();
    await expect(page.getByText("You missed Morning reading").first()).toBeVisible();
    await page.reload();
    await expect(page.getByText("You missed Morning reading").first()).toBeVisible();
    expect(
      (await readCollection(`users/${uid}/activity`)).filter(
        (entry) => entry.kind === "routine-missed",
      ),
    ).toHaveLength(4);
  });
});
