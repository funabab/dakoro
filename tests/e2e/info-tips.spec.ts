import { expect, type Page, test } from "@playwright/test";

/**
 * The owner's alignment rule (2026-11-29): the tip's icon is centred on the
 * label's text, not just the button box on the label box. This measures the
 * svg against a Range over the label's own text, so it would catch an icon
 * pushed even 2px below the glyphs.
 */
type TipRow = { label: string; centreDelta: number; heightDelta: number };

async function measureTips(page: Page): Promise<TipRow[]> {
  return page.evaluate(() => {
    const round = (value: number) => Math.round(value * 100) / 100;
    return [...document.querySelectorAll(".info-line")]
      .map((row) => {
        const tip = row.querySelector<HTMLElement>(".info-tip");
        // The child that carries the text: some rows put a decorative icon
        // before the label's words.
        const label = [...row.children].find(
          (child): child is HTMLElement =>
            child !== tip && (child.textContent ?? "").trim().length > 0,
        );
        const icon = tip?.querySelector<SVGSVGElement>("svg");
        if (!tip || !label || !icon) return null;
        // A closed modal keeps its rows in the DOM while it animates out.
        if (!tip.checkVisibility()) return null;
        const text = document.createRange();
        text.selectNodeContents(label);
        const box = text.getBoundingClientRect();
        const glyphs = icon.getBoundingClientRect();
        const lineHeight = Number.parseFloat(getComputedStyle(label).lineHeight);
        if (box.height === 0 || glyphs.height === 0 || !lineHeight) return null;
        return {
          label: (label.textContent ?? "").trim(),
          centreDelta: round(Math.abs(box.top + box.height / 2 - (glyphs.top + glyphs.height / 2))),
          // A wrapped label is several lines tall; the rule is one line box.
          heightDelta: round(Math.abs(lineHeight - tip.getBoundingClientRect().height)),
        };
      })
      .filter((row): row is TipRow => row !== null);
  });
}

async function expectAligned(page: Page, where: string) {
  const rows = await measureTips(page);
  expect(rows.length, `${where}: no info tips found`).toBeGreaterThan(0);
  for (const row of rows) {
    expect(row.centreDelta, `${where}: "${row.label}" icon is not centred`).toBeLessThanOrEqual(1);
    // The height rule (icon box = one line) is pinned in the unit test; a
    // wrapped label or a half-leading rounding would make it flaky here.
    expect(row.heightDelta, `${where}: "${row.label}" icon box is wildly off`).toBeLessThanOrEqual(
      4,
    );
  }
}

async function gotoApp(page: Page, scenario: string) {
  await page.goto(`/app?fakeChecks=${scenario}`);
  await page.getByRole("button", { name: "Continue as guest" }).click();
  // The gate keeps the splash up until the checks finish and the target
  // route's chunk has loaded; measuring before that finds no labels.
  await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup/);
  await expect(page.locator("#buddy-title")).toBeVisible();
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const) {
  test(`@landing info tips sit centred on their labels at ${viewport.width}`, async ({ page }) => {
    await page.setViewportSize(viewport);

    // Buddy setup: the name field's label and the picker's label.
    await gotoApp(page, "all-ok");
    await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup/);
    await expectAligned(page, "Buddy setup");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL(/\/app\/dashboard/);
    await expect(page.locator("#dash-title")).toBeVisible();

    // Dashboard: notices, Again absent, Upcoming, Check-ins, and the sidebar.
    await expectAligned(page, "dashboard");

    // The setup modal: labelled rows with tips.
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
    await dialog
      .getByRole("textbox", { name: "What are we getting done?" })
      .fill("Thesis chapter 3");
    await expect(dialog.getByText("Watching for")).toBeVisible();
    await expectAligned(page, "setup modal");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);

    // The composer carries one tip after the chips, as the approved preview
    // shows (owner, 2026-11-29); each chip's menu carries none, so nothing
    // can be clipped by the menu's overflow.
    const composerTip = page.getByRole("button", { name: "About Session settings" });
    await expect(composerTip).toBeVisible();
    await page.getByRole("button", { name: "Where: This device" }).click();
    await expect(page.getByRole("menu", { name: "Where" })).toBeVisible();
    await expect(page.getByRole("button", { name: "About Where" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu", { name: "Where" })).toHaveCount(0);
    // Tab reaches the tip right after the last chip.
    await page.getByRole("button", { name: "Mode: Relaxed" }).focus();
    await page.keyboard.press("Tab");
    await expect(composerTip).toBeFocused();
    await page.keyboard.press("Escape");

    // The speech step's title. This tab is already a guest, so the gate sends
    // it straight there.
    await page.goto("/app?fakeChecks=speech-only");
    await expect(page).toHaveURL(/\/app\/onboarding\/speech/);
    await expect(page.locator("#speech-title")).toBeVisible();
    await expectAligned(page, "speech step");
  });
}

/**
 * The layering rule (owner, 2026-11-29): a tip must paint above whatever it
 * opened from. `elementFromPoint` at the tip's centre is the real hit test,
 * so it catches a tooltip left behind a modal backdrop or popover.
 */
async function expectTipOnTop(page: Page, trigger: ReturnType<Page["locator"]>, where: string) {
  // The pointer can still sit where the last overlay's trigger was; the new
  // trigger may now be under it, and a hover that doesn't move is no hover.
  await page.mouse.move(0, 0);
  await trigger.hover();
  const tip = page.locator(".tooltip:visible").last();
  await expect(tip, `${where}: no tooltip opened`).toBeVisible();
  await expect
    .poll(
      async () =>
        tip.evaluate((element) => {
          const box = element.getBoundingClientRect();
          const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
          return Boolean(hit && element.contains(hit));
        }),
      { message: `${where}: the tip paints behind its overlay` },
    )
    .toBe(true);
}

for (const scheme of ["light", "dark"] as const) {
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
  ] as const) {
    test(`@landing info tips paint above their overlay at ${viewport.width}, ${scheme}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await page.emulateMedia({ colorScheme: scheme });
      await gotoApp(page, "all-ok");
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page.locator("#dash-title")).toBeVisible();

      // Inside the setup modal, opened from the sidebar or the phone drawer.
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
      await expectTipOnTop(page, dialog.getByRole("button", { name: "About Where" }), "modal");
      // Escape closes the tooltip first; the second closes the modal.
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);

      // The composer's single tip after the chips, outside any overlay.
      await expectTipOnTop(
        page,
        page.getByRole("button", { name: "About Session settings" }),
        "composer",
      );
      await page.keyboard.press("Escape");

      // Inside the phone drawer, over the model status row.
      if (viewport.width <= 860) {
        await page.getByRole("button", { name: "Menu" }).click();
        const drawer = page.getByRole("dialog", { name: "Menu" });
        await expect(drawer).toBeVisible();
        await expectTipOnTop(
          page,
          drawer.getByRole("button", { name: "About Buddy is ready" }),
          "drawer",
        );
      }
    });
  }
}

/**
 * The composer's tip on a touch screen (owner, 2026-11-29): the (i) after the
 * chips opens on tap, where a tooltip never would, and Tab reaches it.
 */
test.describe("composer tip on touch", () => {
  test.use({ hasTouch: true });

  test("@landing the single chip tip opens on tap and covers all three settings", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoApp(page, "all-ok");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.locator("#dash-title")).toBeVisible();

    const tip = page.getByRole("button", { name: "About Session settings" });
    await tip.scrollIntoViewIfNeeded();
    await tip.tap();
    const pop = page.locator(".info-tip__pop");
    await expect(pop).toBeVisible();
    await expect(pop).toContainText("How this session runs.");
    for (const label of ["Where", "How long", "Mode"]) {
      await expect(pop.getByText(label, { exact: true })).toBeVisible();
    }
    await page.keyboard.press("Escape");
    await expect(pop).toHaveCount(0);

    // Tab reaches it right after the last chip.
    await page.getByRole("button", { name: "Mode: Relaxed" }).focus();
    await page.keyboard.press("Tab");
    await expect(tip).toBeFocused();
  });
});
