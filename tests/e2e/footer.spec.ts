import { expect, type Locator, test } from "@playwright/test";

/**
 * True when the link itself receives a pointer at the centre of its first
 * line box (a wrapped link's whole-box centre can fall between lines).
 */
async function linkIsOnTop(link: Locator) {
  return expect
    .poll(
      async () => {
        await link.evaluate((node) => node.scrollIntoView({ block: "center" }));
        const point = await link.evaluate((node) => {
          const first = node.getClientRects()[0];
          if (!first) {
            return null;
          }
          return [first.left + first.width / 2, first.top + first.height / 2] as const;
        });
        if (!point) {
          return false;
        }
        return link.evaluate((node, [cx, cy]) => document.elementFromPoint(cx, cy) === node, point);
      },
      { timeout: 5_000 },
    )
    .toBe(true);
}

for (const width of [1440, 1024, 768, 390]) {
  test(`@landing every footer link is clickable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const footer = page.locator("footer");
    await expect(footer.locator("a")).toHaveCount(4);
    for (const name of ["See our submission", "Source code", "Privacy", "Terms"]) {
      await linkIsOnTop(footer.getByRole("link", { name, exact: true }));
    }
  });
}

test("@landing the inline submission link is underlined at rest", async ({ page }) => {
  // WCAG 1.4.1: the link sits mid-sentence and must not rely on colour.
  await page.goto("/");
  await expect(page.getByRole("link", { name: "See our submission" })).toHaveCSS(
    "text-decoration-line",
    "underline",
  );
});

test("@landing the Terms link navigates to the terms page", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Terms" }).click();
  await expect(page).toHaveURL(/\/terms$/);
  await expect(page.getByRole("heading", { name: "Terms" })).toBeVisible();
});
