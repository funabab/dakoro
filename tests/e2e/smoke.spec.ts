import { expect, test } from "@playwright/test";

test("@smoke the app loads", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Dakoro · Someone beside you while you work");
});

test("@smoke the dev server hydrates / without a mismatch", async ({ page }) => {
  // The dev server serves every path as the SPA shell; if the client renders
  // the prerendered route instead, React throws the whole tree away.
  const messages: string[] = [];
  page.on("pageerror", (error) => messages.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") {
      messages.push(message.text());
    }
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.waitForTimeout(1_500);
  expect(messages.filter((message) => /hydration failed/i.test(message))).toEqual([]);
});
