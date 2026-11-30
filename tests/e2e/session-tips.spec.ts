import { expect, type Locator, type Page, test } from "@playwright/test";

// One test walks the whole session twice (online, then offline) and opens
// every tip on the way, which is more than the default minute allows.
test.describe.configure({ timeout: 180_000 });

/**
 * The session's info tips, ported from the approved design slice
 * (design/session-slice, tests/e2e/session-info-tips.spec.ts and
 * info-tip-layering.spec.ts) to the real screen. Two owner rules:
 *
 * 1. Alignment: the (i) is centred on the label it follows, within 1px.
 * 2. Layering: a tip paints above the whole session screen, and the thing
 *    at the tip's centre is the tip itself.
 *
 * Everything runs on the session fakes: no screen capture, model or record.
 */

async function signIn(page: Page, scenario: string) {
  await page.goto(`/app?fakeChecks=all-ok&fakeSession=${scenario}`);
  await page.getByRole("button", { name: "Continue as guest" }).click();
  await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup/);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.locator("#dash-title")).toBeVisible();
}

async function startSession(
  page: Page,
  {
    scenario = "default",
    goal,
    offline = false,
  }: { scenario?: string; goal: string; offline?: boolean },
) {
  if (!page.url().includes("/app/dashboard")) {
    await signIn(page, scenario);
  }
  await page.getByRole("textbox", { name: "What are you trying to get done?" }).fill(goal);
  if (offline) {
    await page.getByRole("button", { name: "Where: This device" }).click();
    await page.getByRole("menuitemradio", { name: /Offline/ }).click();
  } else {
    // The dashboard prepares the key names a beat after typing stops.
    await page.waitForFunction(
      () => (document.querySelector(".watch__names")?.children.length ?? 0) > 0,
    );
  }
  await page.locator(".composer").getByRole("button", { name: "Start session" }).click();
  await expect(page).toHaveURL(/\/app\/session/);
  await expect(page.locator(".ses")).toBeVisible();
}

/**
 * Waits until the pointer has left and the label is back at rest. A hovered
 * primary button lifts 2px and springs back over ~220ms; a slower CI worker
 * can still be mid-flight when the measurement runs, which reads as the lift.
 */
async function expectAtRest(label: Locator) {
  // Let the pointer move reach the page before looking for transitions.
  await label.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  // Wait out the hover lift's return, then any follow-up transition.
  await label.evaluate(async (element) => {
    for (let round = 0; round < 2; round += 1) {
      await Promise.allSettled(
        element.getAnimations({ subtree: true }).map((animation) => animation.finished),
      );
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }
  });
  // Backstop: the box itself must hold still for two consecutive samples.
  let previous: string | null = null;
  await expect
    .poll(
      async () => {
        const box = await label.boundingBox();
        if (!box) return false;
        const current = `${box.x},${box.y},${box.width},${box.height}`;
        const still = current === previous;
        previous = current;
        return still;
      },
      { message: "the label never came to rest", intervals: [50], timeout: 5_000 },
    )
    .toBe(true);
}

/** The (i)'s svg is centred on the label's box, centre to centre within 1px. */
async function expectCentred(page: Page, about: string, label: Locator, where: string) {
  // A hovered primary button lifts on its ink shadow; measure the resting box.
  await page.mouse.move(1, 1);
  await expectAtRest(label);
  const icon = page.getByRole("button", { name: about, exact: true }).locator("svg");
  await expect(icon, `${where}: ${about} is not on the page`).toBeVisible();
  const iconBox = await icon.boundingBox();
  const labelBox = await label.boundingBox();
  if (!iconBox || !labelBox) throw new Error(`${where}: ${about} has no box`);
  const raw = iconBox.y + iconBox.height / 2 - (labelBox.y + labelBox.height / 2);
  // Subpixel layout can land a hair over 1px; the rule is one whole pixel.
  const offset = Math.round(raw * 100) / 100;
  test.info().annotations.push({ type: `${where}: ${about}`, description: `${raw.toFixed(2)}px` });
  expect(
    Math.abs(offset),
    `${where}: ${about} is ${raw.toFixed(2)}px off centre`,
  ).toBeLessThanOrEqual(1);
  // The tip stays inside the viewport, with no sideways scroll.
  const width = page.viewportSize()?.width ?? 0;
  expect(iconBox.x + iconBox.width).toBeLessThanOrEqual(width);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    width,
  );
}

/** Opens every tip on the screen and requires it to be the top hit at its centre. */
async function expectTipsOnTop(page: Page, where: string, touch: boolean) {
  const buttons = page.locator("button.info-tip:visible");
  const count = await buttons.count();
  expect(count, `${where}: no info tips found`).toBeGreaterThan(0);
  test.info().annotations.push({ type: `${where}: tips opened`, description: String(count) });
  for (let index = 0; index < count; index += 1) {
    const button = buttons.nth(index);
    const label = await button.getAttribute("aria-label");
    await button.scrollIntoViewIfNeeded();
    if (touch) {
      await button.tap();
    } else {
      // A real pointer path: React Aria opens a tooltip on movement, not on arrival.
      const box = await button.boundingBox();
      if (!box) throw new Error(`${where}: ${label} has no box`);
      await page.mouse.move(box.x - 40, box.y - 40);
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 8 });
    }
    const tip = page.locator(".info-tip__tip:visible, .info-tip__pop:visible").last();
    await expect(tip, `${where}: ${label} did not open`).toBeVisible();
    await expect
      .poll(
        async () =>
          tip.evaluate((element) => {
            const box = element.getBoundingClientRect();
            const hit = document.elementFromPoint(
              box.left + box.width / 2,
              box.top + box.height / 2,
            );
            return Boolean(hit && element.contains(hit));
          }),
        `${where}: ${label} paints behind the screen`,
      )
      .toBe(true);
    // Close it before the next one: Escape closes the popover on touch, and
    // a focus-triggered tooltip needs the focus and pointer gone.
    if (touch) {
      await page.keyboard.press("Escape");
    } else {
      await page.mouse.move(1, 1);
      await button.evaluate((element) => (element as HTMLElement).blur());
    }
    await expect(page.locator(".info-tip__tip:visible, .info-tip__pop:visible")).toHaveCount(0);
  }
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const) {
  for (const scheme of ["light", "dark"] as const) {
    test.describe(`@session session info tips at ${viewport.width}, ${scheme}`, () => {
      test.use({
        viewport,
        colorScheme: scheme,
        hasTouch: viewport.width === 390,
      });

      test("@session centred on their labels and painted on top through the flow", async ({
        page,
      }) => {
        const touch = viewport.width === 390;
        await signIn(page, "done");
        await startSession(page, {
          goal: "Pay the electricity bill and sort out the meter reading before Friday",
        });

        // Intro, typed plan: facts, music and the plan's own tip.
        await expect(page.getByText(/What's your plan\?/)).toBeVisible();
        await expectCentred(page, "About this session", page.locator(".ses-meta"), "intro");
        await expectCentred(
          page,
          "About calming music",
          page.getByRole("button", { name: "Calming music", exact: true }),
          "intro",
        );
        await expectCentred(
          page,
          "About your plan",
          page.getByRole("button", { name: "Skip" }),
          "intro",
        );
        await expectTipsOnTop(page, "intro", touch);

        // Listening: the fourth tip, and no transcript anywhere.
        await page.getByRole("button", { name: "Say it" }).click();
        await expect(page.getByText("Listening", { exact: true })).toBeVisible();
        await expect(page.getByText(/transcript/i)).toHaveCount(0);
        await expectCentred(
          page,
          "About Listening",
          page.getByText("Listening", { exact: true }),
          "listening",
        );
        await expectTipsOnTop(page, "listening", touch);
        await page.getByRole("button", { name: "Cancel" }).click();
        await expect(page.getByText("Listening", { exact: true })).toHaveCount(0);

        // Share: the facts, music and the sharing tip beside Share screen.
        await page.getByRole("button", { name: "Skip" }).click();
        await expect(page.getByRole("button", { name: "Share screen" })).toBeVisible();
        await expectCentred(page, "About this session", page.locator(".ses-meta"), "share");
        await expectCentred(
          page,
          "About calming music",
          page.getByRole("button", { name: "Calming music", exact: true }),
          "share",
        );
        await expectCentred(
          page,
          "About sharing your screen",
          page.getByRole("button", { name: "Share screen" }),
          "share",
        );
        await expectTipsOnTop(page, "share", touch);

        // Watching: facts, music, Watching for, the face (no label) and Buddy's window.
        await page.getByRole("button", { name: "Share screen" }).click();
        await expect(page.getByRole("button", { name: "Open Buddy window" })).toBeVisible();
        await expect(page.getByText(/Watching for/)).toBeVisible();
        await expectCentred(page, "About this session", page.locator(".ses-meta"), "watching");
        await expectCentred(
          page,
          "About calming music",
          page.getByRole("button", { name: "Calming music", exact: true }),
          "watching",
        );
        await expectCentred(
          page,
          "About Watching for",
          page.locator(".stage__resting > span"),
          "watching",
        );
        await expectCentred(
          page,
          "About Buddy's window",
          page.getByRole("button", { name: "Open Buddy window" }),
          "watching",
        );
        await expectTipsOnTop(page, "watching", touch);

        // Stop sharing runs the end flow: praise, save, then the guest reminder.
        await page.evaluate(() => window.__sessionFake?.emitShareStopped());
        await expect(page.getByText("You did it. Bill paid.")).toBeVisible();
        await page.getByRole("button", { name: "Done" }).click();
        await expect(
          page.getByText("This session is saved in this browser only. Sign in to keep it."),
        ).toBeVisible();
        await page.getByRole("button", { name: "Not now" }).click();
        await expect(page.locator("#dash-title")).toBeVisible();

        // An offline session's facts: time and "Not watching", same alignment.
        await startSession(page, { goal: "Cook dinner from the new recipe", offline: true });
        await expect(page.getByText(/I'm not watching anything this time/)).toBeVisible();
        await expectCentred(page, "About this session", page.locator(".ses-meta"), "offline");
        await expectTipsOnTop(page, "offline", touch);
        // Offline waits for Start; only then does the timer run and End exist.
        await page.getByRole("button", { name: "Skip" }).click();
        await expect(page.getByText("Press Start when you're ready.")).toBeVisible();
        await page.getByRole("button", { name: "Start", exact: true }).click();
        await expect(page.getByRole("button", { name: "Open Buddy window" })).toBeVisible();
        await page.getByRole("button", { name: "End", exact: true }).click();
        await expect(page.getByText("Time's up. Did you finish?")).toBeVisible();
      });
    });
  }

  test.describe(`@session session tips on a wrong share at ${viewport.width}`, () => {
    test.use({ viewport, hasTouch: viewport.width === 390 });

    test("@session the share tip stays centred and on top beside Share again", async ({ page }) => {
      await signIn(page, "wrong-surface");
      await startSession(page, { scenario: "wrong-surface", goal: "Pay the bill" });
      await page.getByRole("button", { name: "Skip" }).click();
      await page.getByRole("button", { name: "Share screen" }).click();
      await expect(page.getByText(/not a window or a tab/)).toBeVisible();

      await expectCentred(
        page,
        "About sharing your screen",
        page.getByRole("button", { name: "Share screen" }),
        "wrong share",
      );
      await expectCentred(page, "About this session", page.locator(".ses-meta"), "wrong share");
      await expectTipsOnTop(page, "wrong share", viewport.width === 390);
    });
  });
}
