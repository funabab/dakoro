import { expect, test } from "@playwright/test";

/**
 * Item 20: the hero headline showed "quiet" twice (desktop and phone
 * variants both rendering). Exactly one variant — and one window slot —
 * must be visible at every width, including both sides of the md (768px)
 * breakpoint.
 */
for (const width of [390, 767, 768, 1024, 1440]) {
  test(`@landing exactly one hero headline variant is visible at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await expect(page.locator(".hero")).toHaveAttribute("data-measured", "true");

    const variants = page.locator(".hero-title > span[aria-hidden='true']");
    await expect(variants).toHaveCount(2);
    const visible = await variants.evaluateAll((els) =>
      els.map((el) => getComputedStyle(el).display !== "none"),
    );
    expect(visible.filter(Boolean), `headline variants visible at ${width}px`).toHaveLength(1);

    await expect(page.locator(".hero-window-slot:visible")).toHaveCount(1);

    // The accessible name still carries the full line exactly once.
    await expect(page.getByRole("heading", { name: "Your quiet work buddy." })).toBeVisible();
  });
}
