import { expect, type Page, test } from "@playwright/test";

/**
 * The owner's alignment rule (2026-11-29): a label and its info icon share one
 * inline-flex row, centred on each other, and the icon's box is exactly one
 * line of the label. This measures the real boxes, not the CSS.
 */
type TipRow = { label: string; centreDelta: number; heightDelta: number };

async function measureTips(page: Page): Promise<TipRow[]> {
  return page.evaluate(() => {
    const round = (value: number) => Math.round(value * 100) / 100;
    return [...document.querySelectorAll(".info-line")]
      .map((row) => {
        const tip = row.querySelector<HTMLElement>(".info-tip");
        const label = [...row.children].find((child) => child !== tip) as HTMLElement | undefined;
        if (!tip || !label) return null;
        // A closed modal keeps its rows in the DOM while it animates out.
        if (!tip.checkVisibility()) return null;
        const l = label.getBoundingClientRect();
        const t = tip.getBoundingClientRect();
        const lineHeight = Number.parseFloat(getComputedStyle(label).lineHeight);
        if (l.height === 0 || t.height === 0 || !lineHeight) return null;
        return {
          label: (label.textContent ?? "").trim(),
          centreDelta: round(Math.abs(l.top + l.height / 2 - (t.top + t.height / 2))),
          // A wrapped label is several lines tall; the rule is one line box.
          heightDelta: round(Math.abs(lineHeight - t.height)),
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
  test(`info tips sit centred on their labels at ${viewport.width}`, async ({ page }) => {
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

    // The composer's chip popovers carry the same tips.
    for (const name of ["Where: This device", "How long: 25 minutes", "Mode: Relaxed"]) {
      await page.getByRole("button", { name }).click();
      await expect(page.locator(".setup-head.info-line")).toBeVisible();
      await expectAligned(page, `${name} popover`);
      await page.keyboard.press("Escape");
      await expect(page.locator(".setup-head.info-line")).toHaveCount(0);
    }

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
    test(`info tips paint above their overlay at ${viewport.width}, ${scheme}`, async ({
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

      // Inside a chip's popover on the dashboard.
      await page.getByRole("button", { name: "Where: This device" }).click();
      const head = page.locator(".setup-head.info-line").last();
      await expect(head).toBeVisible();
      await expectTipOnTop(page, head.getByRole("button", { name: "About Where" }), "chip popover");
      // Escape closes the tip first; the second closes the popover.
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await expect(head).toHaveCount(0);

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
