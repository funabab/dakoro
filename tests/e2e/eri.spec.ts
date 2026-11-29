import { expect, test } from "@playwright/test";

/** Item 3/10: who-for Eri is a real button at headline scale. */
test("who-for Eri is clickable and headline-sized", async ({ page }) => {
  await page.goto("/");
  const section = page.locator('section[aria-labelledby="who-for-title"]');
  const eri = section.getByRole("button", { name: "Say hi to Eri" });
  await eri.scrollIntoViewIfNeeded();
  await expect(eri).toBeVisible();

  const box = await eri.boundingBox();
  if (!box) {
    throw new Error("missing who-for Eri box");
  }
  expect(box.height, "Eri at headline scale").toBeGreaterThanOrEqual(48);

  await eri.click();
  const says = section.locator('span[aria-live="polite"]');
  await expect(says).toContainText("Eri says:");
  const first = await says.textContent();
  await eri.click();
  const second = await says.textContent();
  expect(second, "bubble line rotates").not.toBe(first);
});

/** Item 7: FAQ Eri click rotates its line. */
test("FAQ Eri click rotates its line", async ({ page }) => {
  await page.goto("/");
  const section = page.locator("section#faq");
  const eri = section.getByRole("button", { name: "Say hi to Eri" });
  await eri.scrollIntoViewIfNeeded();
  await expect(eri).toBeVisible();

  const says = section.locator('span[aria-live="polite"]');
  const before = await says.textContent();
  await eri.click();
  await expect(says).not.toHaveText(before ?? "");
  const after = await says.textContent();
  expect(after, "line announced politely").toContain("Eri says:");
});
