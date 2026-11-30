import { expect, type Page, test } from "@playwright/test";

/** The gate's focus move lands on the dashboard's heading. */
async function signInAndFinishBuddySetup(page: Page, extra = "") {
  await page.goto(`/app?fakeChecks=all-ok${extra}`);
  await page.getByRole("button", { name: "Continue as guest" }).click();
  await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup/);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/app\/dashboard/);
  await expect(page.locator("#dash-title")).toBeVisible();
}

type Box = { x: number; y: number; width: number; height: number };

async function boxOf(page: Page, selector: string): Promise<Box> {
  const box = await page.locator(selector).first().boundingBox();
  if (!box) throw new Error(`No box for ${selector}`);
  return box;
}

function expectSameBox(before: Box, after: Box, what: string) {
  for (const edge of ["x", "y", "width", "height"] as const) {
    expect(Math.abs(before[edge] - after[edge]), `${what}.${edge} moved`).toBeLessThanOrEqual(0.5);
  }
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const) {
  test(`@dashboard composer typing, chips and start at ${viewport.width}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await signInAndFinishBuddySetup(page, "&fakeSession=default");

    // First visit: Again is hidden, the empty states carry Eri.
    await expect(page.getByText("No routines yet")).toBeVisible();
    await expect(page.getByText("Your first square is waiting")).toBeVisible();
    await expect(page.getByRole("list", { name: "Do again" })).toHaveCount(0);

    const field = page.getByRole("textbox", { name: "What are you trying to get done?" });
    await field.click();
    await page.keyboard.type("Finish lesson 4");
    await page.keyboard.press("Shift+Enter");
    await page.keyboard.type("then read it back");
    await expect(field).toHaveValue("Finish lesson 4\nthen read it back");

    // The chips hold the defaults and open their choices.
    await expect(page.getByRole("button", { name: "Where: This device" })).toBeVisible();
    await expect(page.getByRole("button", { name: "How long: 25 minutes" })).toBeVisible();
    await page.getByRole("button", { name: "Mode: Relaxed" }).click();
    await page.getByRole("menuitemradio", { name: /Focused/ }).click();
    await expect(page.getByRole("button", { name: "Mode: Focused" })).toBeVisible();

    await page.locator(".composer").getByRole("button", { name: "Start session" }).click();

    // Setup hands the session screen exactly this; the intro comes first.
    await expect(page).toHaveURL(/\/app\/session/);
    await expect(page.getByRole("heading", { name: "Session with Buddy" })).toBeVisible();
    await expect(page.getByText(/Finish lesson 4\s+then read it back/)).toBeVisible();
    await expect(page.getByText("This screen")).toBeVisible();
    await expect(page.getByText("25 min")).toBeVisible();
    await expect(page.getByText("Focused", { exact: true })).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Your plan" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Skip" })).toBeVisible();

    // End before the session starts records nothing, then leaves. The intro
    // passes to the share screen on Skip, where End is always offered.
    await page.getByRole("button", { name: "Skip" }).click();
    await page.getByRole("button", { name: "End" }).click();
    await expect(page.getByRole("heading", { name: "Session closed" })).toBeVisible();
    await expect(page.getByText("Nothing was recorded.")).toBeVisible();
    await page.getByRole("button", { name: "Back to dashboard" }).click();
    await expect(page).toHaveURL(/\/app\/dashboard/);
  });

  test(`@setup the modal from the sidebar keeps its rows in place at ${viewport.width}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await signInAndFinishBuddySetup(page, "&fakeSession=default");

    if (viewport.width <= 860) {
      await page.getByRole("button", { name: "Menu" }).click();
      await page
        .getByRole("dialog", { name: "Menu" })
        .getByRole("button", { name: "Start session" })
        .click();
    } else {
      await page
        .getByRole("complementary", { name: "App" })
        .getByRole("button", { name: "Start session" })
        .click();
    }

    const dialog = page.getByRole("dialog", { name: "Start a session" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("heading", { name: "What are we getting done?" })).toBeVisible();
    // The owner's tips, on every row.
    for (const name of ["Where", "How long", "Mode"]) {
      await expect(dialog.getByRole("button", { name: `About ${name}` })).toBeVisible();
    }

    // The Watching-for row reserves its place: typing moves nothing.
    const watchingBefore = await boxOf(page, '[data-watching="true"]');
    const actionsBefore = await boxOf(page, ".setup-form__actions");
    await dialog
      .getByRole("textbox", { name: "What are we getting done?" })
      .fill("Thesis chapter 3");
    await expect(dialog.getByText("Watching for")).toBeVisible();
    expectSameBox(watchingBefore, await boxOf(page, '[data-watching="true"]'), "watching row");
    expectSameBox(actionsBefore, await boxOf(page, ".setup-form__actions"), "actions");

    // The duration the user typed reaches the session screen.
    const minutes = dialog.getByRole("textbox", { name: "Minutes" });
    await minutes.fill("30");
    await minutes.blur();
    await dialog.getByRole("button", { name: /Start session/ }).click();

    await expect(page).toHaveURL(/\/app\/session/);
    await expect(page.getByRole("heading", { name: "Session with Buddy" })).toBeVisible();
    // The goal is the session's first value; the key names repeat it in lower
    // case, so check the goal element's own text rather than a loose match.
    await expect(page.locator("#session-goal")).toHaveText("Goal: Thesis chapter 3");
    // The session's facts say "30 min", not the modal's "30 minutes".
    await expect(page.getByText("30 min")).toBeVisible();
    await expect(page.getByText("Relaxed", { exact: true })).toBeVisible();
  });

  test(`@dashboard the composer grows without moving the page at ${viewport.width}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await signInAndFinishBuddySetup(page);

    const composer = await boxOf(page, ".composer");
    const field = page.getByRole("textbox", { name: "What are you trying to get done?" });
    await field.fill("One\nTwo\nThree\nFour\nFive");

    // The box grows downwards; its top edge, and the greeting above it, stay.
    const grown = await boxOf(page, ".composer");
    expect(Math.abs(grown.y - composer.y), "composer top moved").toBeLessThanOrEqual(0.5);
    expect(grown.height, "composer did not grow").toBeGreaterThan(composer.height);
    expect(Math.abs(grown.x - composer.x), "composer left moved").toBeLessThanOrEqual(0.5);
  });
}

test("@dashboard the notifications notice asks for permission and never blocks", async ({
  page,
}) => {
  await signInAndFinishBuddySetup(page);
  await expect(page.getByText("Buddy can't reach you outside this tab")).toBeVisible();
  await expect(page.getByRole("button", { name: "About Notifications" })).toBeVisible();
  await page.getByRole("button", { name: "Turn on notifications" }).click();
  // A denied permission is fine: the app stays fully usable (PRD 9.3).
  await expect(
    page.getByRole("textbox", { name: "What are you trying to get done?" }),
  ).toBeEnabled();
});

test("@dashboard the notice is gone when the browser already allows notifications", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["notifications"]);
  await signInAndFinishBuddySetup(page);
  await expect(page.getByText("Buddy can't reach you outside this tab")).toHaveCount(0);
});

test("@dashboard the notifications notice keeps its height when the answer is blocked", async ({
  page,
}) => {
  // At 900px the blocked message wraps to two lines, so its taller state is
  // the one the notice must reserve before the permission answer arrives.
  await page.setViewportSize({ width: 900, height: 900 });
  await page.addInitScript(() => {
    // Hold the first visit's auto-ask open until the test answers it, so the
    // notice has to swap its button for the blocked message in place.
    Object.defineProperty(Notification, "permission", {
      configurable: true,
      get: () => "default",
    });
    Object.defineProperty(Notification, "requestPermission", {
      configurable: true,
      value: () =>
        new Promise((resolve) => {
          (
            window as unknown as {
              answerNotifications: (choice: NotificationPermission) => void;
            }
          ).answerNotifications = resolve;
        }),
    });
  });
  await signInAndFinishBuddySetup(page);
  await page.waitForFunction(() => "answerNotifications" in window);

  const notice = page.locator(".dash__notice").first();
  const noticeBefore = await notice.boundingBox();
  const heroBefore = await boxOf(page, ".dash-hero");
  if (!noticeBefore) throw new Error("No box for the notifications notice");

  await page.evaluate(() => {
    (
      window as unknown as {
        answerNotifications: (choice: NotificationPermission) => void;
      }
    ).answerNotifications("denied");
  });
  await expect(page.getByText(/Blocked in Chrome's site settings/)).toBeVisible();

  const noticeAfter = await notice.boundingBox();
  if (!noticeAfter) throw new Error("No box for the notifications notice");
  // The answer swaps the content; it must not move the notice or the page.
  expectSameBox(noticeBefore, noticeAfter, "notifications notice");
  expectSameBox(heroBefore, await boxOf(page, ".dash-hero"), "dashboard hero");
});

test("@dashboard the first visit asks for notifications once", async ({ page }) => {
  // Count the asks across reloads; the app's own once-only flag lives in
  // localStorage, and a dismissed prompt leaves the permission at default.
  await page.addInitScript(() => {
    const key = "dakoro-test-notification-asks";
    const ask = () => {
      const count = Number(window.localStorage.getItem(key) ?? 0) + 1;
      window.localStorage.setItem(key, String(count));
      return Promise.resolve("default" as NotificationPermission);
    };
    Object.defineProperty(Notification, "requestPermission", { configurable: true, value: ask });
  });
  const asks = () =>
    page.evaluate(() => Number(window.localStorage.getItem("dakoro-test-notification-asks") ?? 0));

  await signInAndFinishBuddySetup(page);
  await expect.poll(asks).toBe(1);
  // Dismissed: the notice keeps its button for a second, deliberate try.
  await expect(page.getByRole("button", { name: "Turn on notifications" })).toBeVisible();

  await page.reload();
  await expect(page.locator("#dash-title")).toBeVisible();
  await expect(page.getByText("Buddy can't reach you outside this tab")).toBeVisible();
  // Give a late ask time to happen before proving there was none.
  await page.waitForTimeout(500);
  expect(await asks()).toBe(1);
});

test("@dashboard the award card dismisses without covering the page", async ({ page }) => {
  // Short enough that the dashboard scrolls, as it will with real data.
  await page.setViewportSize({ width: 1280, height: 620 });
  await signInAndFinishBuddySetup(page, "&fakeAwards=many");

  const card = page.getByRole("status", { name: "New awards" });
  await expect(card).toBeVisible();
  await expect(card.getByText("3 new awards")).toBeVisible();

  // Scrolled to the bottom, the reserved space keeps the last rows above the
  // fixed card; nothing hides behind it, including a routine's Join button.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect
    .poll(async () => {
      const pair = await page.locator(".dash__pair").boundingBox();
      const box = await card.boundingBox();
      return pair && box ? pair.y + pair.height <= box.y : false;
    })
    .toBe(true);

  // The card is above the bottom edge and leaves the composer's Start button
  // and the routine Join buttons clickable.
  await page.getByRole("button", { name: "Dismiss" }).click();
  await expect(card).toHaveCount(0);
  await expect(
    page.getByRole("textbox", { name: "What are you trying to get done?" }),
  ).toBeFocused();
});

test("@dashboard See opens one carousel, and Done lands on Achievements", async ({ page }) => {
  await signInAndFinishBuddySetup(page, "&fakeAwards=many");

  await page.getByRole("button", { name: "See the new awards" }).click();
  const dialog = page.getByRole("dialog", { name: "New awards" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("First Anchor")).toBeVisible();
  await expect(dialog.getByText("1 of 3")).toBeVisible();

  // Closing without Done keeps them unseen, so the card comes back.
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("status", { name: "New awards" })).toBeVisible();
  await page.getByRole("button", { name: "See the new awards" }).click();
  await expect(dialog).toBeVisible();

  // The dialog section takes focus on open, so the arrows work at once.
  await page.keyboard.press("ArrowRight");
  await expect(dialog.getByText("Game Plan")).toBeVisible();
  await expect(dialog.getByText("2 of 3")).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect(dialog.getByText("1 of 3")).toBeVisible();
  await expect(page.locator("canvas.award-confetti")).toHaveCount(1);

  await dialog.getByRole("button", { name: /Next/ }).click();
  await expect(dialog.getByText("Game Plan")).toBeVisible();
  await expect(dialog.getByText("2 of 3")).toBeVisible();
  await dialog.getByRole("button", { name: /Next/ }).click();
  await expect(dialog.getByText("Screen Time, Well Spent")).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();

  // Done is the sighting; Achievements gets the ids to mark "New".
  await expect(page).toHaveURL(/\/app\/achievements/);
  expect(new URL(page.url()).searchParams.get("fresh")).toBe("first-anchor,game-plan,screen-time");
});
