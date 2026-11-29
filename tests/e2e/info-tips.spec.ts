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
        const l = label.getBoundingClientRect();
        const t = tip.getBoundingClientRect();
        if (l.height === 0 || t.height === 0) return null;
        return {
          label: (label.textContent ?? "").trim(),
          centreDelta: round(Math.abs(l.top + l.height / 2 - (t.top + t.height / 2))),
          heightDelta: round(Math.abs(l.height - t.height)),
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
    expect(row.heightDelta, `${where}: "${row.label}" icon box ≠ line height`).toBeLessThanOrEqual(
      1,
    );
  }
}

async function gotoApp(page: Page, scenario: string) {
  await page.goto(`/app?fakeChecks=${scenario}`);
  await page.getByRole("button", { name: "Continue as guest" }).click();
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

    // Dashboard: notices, Again absent, Upcoming, Check-ins, and the sidebar.
    await expectAligned(page, "dashboard");

    // The setup modal: labelled rows with tips.
    await page.getByRole("button", { name: "Start session" }).click();
    const dialog = page.getByRole("dialog", { name: "Start a session" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("textbox").fill("Thesis chapter 3");
    await expect(dialog.getByText("Watching for")).toBeVisible();
    await expectAligned(page, "setup modal");
    await page.keyboard.press("Escape");

    // The composer's chip popovers carry the same tips.
    for (const name of ["Where: This device", "How long: 25 minutes", "Mode: Relaxed"]) {
      await page.getByRole("button", { name }).click();
      await expect(page.locator(".setup-head.info-line")).toBeVisible();
      await expectAligned(page, `${name} popover`);
      await page.keyboard.press("Escape");
    }

    // The speech step's title. This tab is already a guest, so the gate sends
    // it straight there.
    await page.goto("/app?fakeChecks=speech-only");
    await expect(page).toHaveURL(/\/app\/onboarding\/speech/);
    await expectAligned(page, "speech step");
  });
}
