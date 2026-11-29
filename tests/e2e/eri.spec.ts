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

for (const width of [1440, 390]) {
  test(`Eri's bubble clears the headline at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const section = page.locator('section[aria-labelledby="who-for-title"]');
    const eri = section.getByRole("button", { name: "Say hi to Eri" });
    await eri.scrollIntoViewIfNeeded();
    await eri.click();
    await eri.click();
    await eri.click(); // The longest line, "I'll sit with you."
    const bubble = section.locator(".deco-bubble").filter({ hasText: "I’ll sit with you." });
    await expect(bubble).toBeVisible();
    await page.waitForTimeout(800);
    const bubbleBox = await bubble.boundingBox();
    if (!bubbleBox) {
      throw new Error("missing Eri bubble box");
    }
    const wordBoxes = await page
      .locator('#who-for-title [aria-hidden="true"] > span')
      .evaluateAll((nodes) =>
        nodes.map((node) => {
          const { left, top, right, bottom } = node.getBoundingClientRect();
          return { left, top, right, bottom };
        }),
      );
    for (const box of wordBoxes) {
      const overlaps =
        box.right > bubbleBox.x &&
        box.left < bubbleBox.x + bubbleBox.width &&
        box.bottom > bubbleBox.y &&
        box.top < bubbleBox.y + bubbleBox.height;
      expect(overlaps, "bubble covers headline text").toBe(false);
    }
  });
}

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
