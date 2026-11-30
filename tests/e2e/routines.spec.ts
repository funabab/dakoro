import { readFile } from "node:fs/promises";
import { TZDate } from "@date-fns/tz";
import { expect, type Locator, type Page, test } from "@playwright/test";

/** The routines flow drives several dialogs; the emulator adds a little wait. */
test.describe.configure({ timeout: 120_000 });

type Box = { x: number; y: number; width: number; height: number };

async function signInAndOpenRoutines(page: Page) {
  await page.goto("/app?fakeChecks=all-ok&fakeSession=default");
  await page.getByRole("button", { name: "Continue as guest" }).click();
  await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup/);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.locator("#dash-title")).toBeVisible();
  await page.goto("/app/routines?fakeChecks=all-ok&fakeSession=default");
  await expect(page.locator("#routines-title")).toBeVisible();
}

async function boxOf(page: Page, selector: string): Promise<Box> {
  const box = await page.locator(selector).first().boundingBox();
  if (!box) throw new Error(`No box for ${selector}`);
  return box;
}

/**
 * A HeroUI NumberField commits on its own keys, not on `fill`: Playwright's
 * fill only writes the input's value, so the schedule behind it kept the old
 * count. Type the digits and leave the field.
 */
async function typeNumber(field: Locator, value: string) {
  await field.click();
  await field.press("ControlOrMeta+a");
  await field.pressSequentially(value);
  await field.press("Tab");
}

function expectSameBox(before: Box, after: Box, what: string) {
  for (const edge of ["x", "y", "width", "height"] as const) {
    expect(Math.abs(before[edge] - after[edge]), `${what}.${edge} moved`).toBeLessThanOrEqual(0.5);
  }
}

test("@routines create a daily and a custom repeat, edit, calendar file, skip, delete and join", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAndOpenRoutines(page);

  // Empty: Eri and one way in.
  await expect(page.getByRole("heading", { name: "No routines yet" })).toBeVisible();
  await expect(page.getByText("A routine is a session on a schedule.")).toBeVisible();
  await expect(page.getByRole("button", { name: "About Routines" })).toBeVisible();

  // --- A daily routine with the default schedule. ---
  await page.getByRole("button", { name: "New routine" }).click();
  const newDialog = page.getByRole("dialog", { name: "New routine" });
  await expect(newDialog).toBeVisible();
  await expect(newDialog.getByRole("textbox", { name: "Goal" })).toBeFocused();
  for (const name of ["Name", "Where", "How long", "Mode", "Starts", "Repeats", "Ends"]) {
    await expect(newDialog.getByRole("button", { name: `About ${name}` })).toBeVisible();
  }
  await expect(newDialog.getByRole("radio", { name: "Daily" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await newDialog.getByRole("textbox", { name: "Goal" }).fill("Read one chapter");
  await expect(newDialog.getByRole("textbox", { name: "Name" })).toHaveAttribute(
    "placeholder",
    "Read one chapter",
  );
  await newDialog.getByRole("button", { name: "Create routine" }).click();

  const created = page.getByRole("dialog", { name: "Read one chapter" });
  await expect(created).toBeVisible();
  await expect(created.locator(".routine-created__when")).toContainText("07:00");
  await expect(created.getByRole("button", { name: "Calendar file", exact: true })).toBeVisible();
  await expect(created.getByRole("button", { name: "Google Calendar" })).toBeVisible();
  await expect(created.getByRole("button", { name: "About Calendar file" })).toBeVisible();
  await created.getByRole("button", { name: "Done" }).click();
  await expect(created).toHaveCount(0);
  await expect(page.getByText("Read one chapter")).toBeVisible();

  // --- A custom repeat: every 2 weeks on Monday and Thursday, 12 times. ---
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
  const customCreated = page.getByRole("dialog", { name: "Guitar practice" });
  await expect(customCreated).toBeVisible();
  await customCreated.getByRole("button", { name: "Done" }).click();
  await expect(customCreated).toHaveCount(0);

  // --- The calendar file carries the same rule and the zone's VTIMEZONE. ---
  await page.getByRole("button", { name: "More for Guitar practice" }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("menuitem", { name: "Calendar file" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("Guitar-practice.ics");
  const file = await download.path();
  if (!file) throw new Error("No downloaded calendar file");
  const ics = await readFile(file, "utf8");
  expect(ics).toContain("BEGIN:VCALENDAR");
  expect(ics).toContain("BEGIN:VTIMEZONE");
  expect(ics).toContain("RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH;COUNT=12");
  expect(ics).toMatch(/DTSTART;TZID=[^:]+:\d{8}T\d{6}/);
  expect(ics).toContain("BEGIN:VALARM");
  expect(ics).toContain("TRIGGER:PT0S");
  expect(ics).toContain("SUMMARY:Guitar practice");

  // --- Editing changes the name and keeps the rule. ---
  await page.getByRole("button", { name: "More for Guitar practice" }).click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  const edit = page.getByRole("dialog", { name: "Edit routine" });
  await expect(edit.getByText("Changes apply from the next occurrence.")).toBeVisible();
  const name = edit.getByRole("textbox", { name: "Name" });
  await name.fill("Guitar");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Guitar", { exact: true })).toBeVisible();

  // The row menu is a real menu from the keyboard, and Escape closes it.
  const menuButton = page.getByRole("button", { name: "More for Guitar" });
  await menuButton.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(menuButton).toBeFocused();

  // --- Skipping logs the occurrence before the next one. ---
  // Pin the trusted clock well before the routines existed, so no occurrence
  // can be in its join window whatever time the suite runs; then Skip is
  // always allowed (PRD 9.11) and the chip can be checked deterministically.
  // The app recorded the browser's zone at first sign-in (PRD 9.2).
  const zone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  const today = new TZDate(Date.now(), zone);
  const tomorrowAt = new TZDate(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() + 1,
    7,
    1,
    zone,
  ).getTime();
  let fakeNow = Date.UTC(2020, 0, 1);
  const origin = new URL(page.url()).origin;
  await page.route(`${origin}/**`, async (route) => {
    if (route.request().method() === "HEAD") {
      await route.fulfill({
        status: 200,
        headers: { date: new Date(fakeNow).toUTCString() },
        body: "",
      });
      return;
    }
    await route.continue();
  });
  await page.reload();
  await expect(page.locator("#routines-title")).toBeVisible();
  // With the clock in 2020, "today" and "tomorrow" no longer name the next
  // start; a dated line proves the page took the pinned clock.
  await expect(
    page.getByText(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2} \w{3}, 07:00$/).first(),
  ).toBeVisible();
  await expect(page.getByText(/^Now ·/)).toHaveCount(0);
  await page.getByRole("button", { name: "More for Guitar" }).click();
  await page.getByRole("menuitem", { name: /^Skip / }).click();
  await expect(page.getByText(/^Skipped /)).toBeVisible();

  // --- Deleting asks first and removes it; the daily routine stays. ---
  await page.getByRole("button", { name: "More for Guitar" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText("Delete Guitar?");
  await expect(confirm).toContainText("Its upcoming sessions go. Past activity and awards stay.");
  await confirm.getByRole("button", { name: "Delete routine" }).click();
  await expect(page.getByRole("button", { name: "More for Guitar" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "More for Read one chapter" })).toBeVisible();

  // --- Joining: the trusted clock says tomorrow 07:01, inside the window. ---
  fakeNow = tomorrowAt;
  await page.reload();
  await expect(page.locator("#routines-title")).toBeVisible();
  await expect(page.getByText("Now · 9 min left")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Join Read one chapter" }).click();

  await expect(page).toHaveURL(/\/app\/session/);
  await expect(page.locator(".ses")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Read one chapter" })).toBeVisible();
  await expect(page.getByText("Read one chapter", { exact: true }).first()).toBeVisible();
});

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const) {
  test(`@routines the editor keeps its rows still at ${viewport.width}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await signInAndOpenRoutines(page);
    await page.getByRole("button", { name: "New routine" }).click();
    const dialog = page.getByRole("dialog", { name: "New routine" });
    await expect(dialog).toBeVisible();

    const before = {
      form: await boxOf(page, ".routine-form__cols"),
      schedule: await boxOf(page, ".repeat"),
      summary: await boxOf(page, ".repeat__summary"),
      actions: await boxOf(page, ".routine-form__actions"),
      watching: await boxOf(page, ".routine-form .setup-row[data-watching]"),
    };

    await dialog.getByRole("textbox", { name: "Goal" }).fill("Read one chapter");
    await dialog.getByRole("radio", { name: "Weekly" }).click();
    await dialog.getByRole("radio", { name: "After" }).click();
    await typeNumber(dialog.getByRole("textbox", { name: "How many times" }), "12");
    await dialog.getByRole("radio", { name: "Offline" }).click();

    expectSameBox(before.form, await boxOf(page, ".routine-form__cols"), "form");
    expectSameBox(before.schedule, await boxOf(page, ".repeat"), "schedule");
    expectSameBox(before.summary, await boxOf(page, ".repeat__summary"), "summary");
    expectSameBox(before.actions, await boxOf(page, ".routine-form__actions"), "actions");
    expectSameBox(
      before.watching,
      await boxOf(page, ".routine-form .setup-row[data-watching]"),
      "watching row",
    );

    // Every choice really changed the schedule behind the still rows.
    await expect(dialog.getByText(/Every \w+day at 07:00, 12 times/)).toBeVisible();
  });
}

test("@routines the page and its tips are keyboard and screen-reader paths", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAndOpenRoutines(page);

  // The heading's tip opens on keyboard focus, and stays above the page.
  const headingTip = page.getByRole("button", { name: "About Routines" });
  await headingTip.focus();
  const tooltip = page.locator(".info-tip__tip:visible").last();
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toContainText("A routine is a session on a schedule.");
  await expect
    .poll(async () =>
      tooltip.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        return Boolean(hit && element.contains(hit));
      }),
    )
    .toBe(true);
  await page.keyboard.press("Escape");

  // The editor opens on the goal, and its tips paint above the modal.
  await page.getByRole("button", { name: "New routine" }).click();
  const dialog = page.getByRole("dialog", { name: "New routine" });
  await expect(dialog.getByRole("textbox", { name: "Goal" })).toBeFocused();
  const starts = dialog.getByRole("button", { name: "About Starts" });
  await starts.focus();
  const innerTip = page.locator(".info-tip__tip:visible").last();
  await expect(innerTip).toContainText("Each session can be joined");
  await expect
    .poll(async () =>
      innerTip.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        return Boolean(hit && element.contains(hit));
      }),
    )
    .toBe(true);

  // The label and its icon share a line: the icon's centre is the text's.
  const alignment = await starts.evaluate((tip) => {
    const row = tip.closest(".info-line");
    const label = row
      ? [...row.children].find(
          (child) => child !== tip && (child.textContent ?? "").trim().length > 0,
        )
      : null;
    const icon = tip.querySelector("svg");
    if (!label || !icon) return null;
    const text = document.createRange();
    text.selectNodeContents(label);
    const textBox = text.getBoundingClientRect();
    const iconBox = icon.getBoundingClientRect();
    return Math.abs(textBox.top + textBox.height / 2 - (iconBox.top + iconBox.height / 2));
  });
  expect(alignment).not.toBeNull();
  expect(alignment ?? 99).toBeLessThanOrEqual(1);

  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});
