import { expect, test } from "@playwright/test";

test("the app loads", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Dakoro · Someone beside you while you work");
});
