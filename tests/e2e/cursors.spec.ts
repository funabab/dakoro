import { expect, type Locator, test } from "@playwright/test";

async function cursorOf(locator: Locator) {
  return locator.evaluate((node) => getComputedStyle(node).cursor);
}

async function expectCursorArt(locator: Locator, file: string, hot: string) {
  const cursor = await cursorOf(locator.first());
  expect(cursor, await locator.first().evaluate((node) => node.outerHTML.slice(0, 80))).toContain(
    file,
  );
  expect(cursor, "hotspot").toContain(hot);
  expect(cursor, "illustrated art first").toContain("url(");
}

test("@landing landing controls resolve to the 28px illustrated cursors", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".hero")).toHaveAttribute("data-measured", "true");

  await expectCursorArt(page.locator("footer a"), "cursor-pointer-28.png", "3 3");
  const eris = page.getByRole("button", { name: "Say hi to Eri" });
  await expect(eris).toHaveCount(3);
  for (const eri of await eris.all()) {
    await expectCursorArt(eri, "cursor-pointer-28.png", "3 3");
  }
  await expectCursorArt(page.locator(".nav-toggle"), "cursor-pointer-28.png", "3 3");
  await expectCursorArt(page.locator(".marquee").first(), "cursor-grab-28.png", "14 14");

  // Pressed marquee: grabbing art.
  const marquee = page.locator(".marquee").first();
  await marquee.evaluate((node) => node.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(300);
  const box = await marquee.boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await expectCursorArt(marquee, "cursor-grabbing-28.png", "14 14");
    await page.mouse.up();
  }
});

test("@landing the portaled menu resolves to the 28px illustrated cursors", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Open menu" }).click();
  await expect(page.locator(".nav-menu-overlay")).toBeVisible();

  await expectCursorArt(page.locator(".nav-menu-overlay"), "cursor-default-28.png", "3 3");
  await expectCursorArt(page.locator(".nav-menu-link").first(), "cursor-pointer-28.png", "3 3");
  await expectCursorArt(
    page.locator(".nav-menu-external a[href]:not([aria-disabled])"),
    "cursor-pointer-28.png",
    "3 3",
  );
  await expectCursorArt(
    page.locator('.nav-menu-external a[aria-disabled="true"]'),
    "cursor-default-28.png",
    "3 3",
  );
  await expectCursorArt(
    page.locator(".nav-menu-cta a, .nav-menu-cta button"),
    "cursor-pointer-28.png",
    "3 3",
  );
  await expectCursorArt(page.locator(".nav-menu-close button"), "cursor-pointer-28.png", "3 3");
});

test("@landing the portaled film dialog resolves to the 28px illustrated cursors", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator(".hero")).toHaveAttribute("data-measured", "true");
  // Click the visible window (a real pointer hit), not the button's
  // full-stage box — most of it is clipped away.
  const slot = page.locator(".hero-window-slot:visible");
  const box = await slot.boundingBox();
  if (!box) {
    throw new Error("missing resting window box");
  }
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator(".film-panel")).toBeVisible();

  await expectCursorArt(page.locator(".film-backdrop"), "cursor-default-28.png", "3 3");
  await expectCursorArt(page.locator(".film-close"), "cursor-pointer-28.png", "3 3");
  await expectCursorArt(page.locator(".film-panel a").first(), "cursor-pointer-28.png", "3 3");
});

test.describe("2x displays", () => {
  test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

  test("@landing 2x pins the exact 56px hotspots", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".hero")).toHaveAttribute("data-measured", "true");
    expect(await page.evaluate(() => window.devicePixelRatio)).toBe(2);

    await expectCursorArt(page.locator("footer a"), "cursor-pointer-56.png", "5 5");
    await page.getByRole("button", { name: "Open menu" }).click();
    await expect(page.locator(".nav-menu-overlay")).toBeVisible();
    await expectCursorArt(page.locator(".nav-menu-overlay"), "cursor-default-56.png", "5 5");
    await expectCursorArt(page.locator(".nav-menu-link").first(), "cursor-pointer-56.png", "5 5");
  });
});
