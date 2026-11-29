import { expect, test } from "@playwright/test";

/** Item 3/10: who-for Eri is a real button at headline scale. */
test("@landing who-for Eri is clickable and headline-sized", async ({ page }) => {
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

for (const width of [1440, 1024, 768, 390]) {
  test(`@landing Eri's bubble clears the headline and the marquee at ${width}px`, async ({
    page,
  }) => {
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
    const intersects = (box: { left: number; top: number; right: number; bottom: number }) =>
      box.right > bubbleBox.x &&
      box.left < bubbleBox.x + bubbleBox.width &&
      box.bottom > bubbleBox.y &&
      box.top < bubbleBox.y + bubbleBox.height;
    for (const box of wordBoxes) {
      expect(intersects(box), "bubble covers headline text").toBe(false);
    }

    // The bubble may sit over the marquee strip on narrow screens, but it
    // must paint above the transformed bands that come later in the DOM.
    const bandBoxes = await page.locator(".marquee-band").evaluateAll((nodes) =>
      nodes.map((node) => {
        const { left, top, right, bottom } = node.getBoundingClientRect();
        return { left, top, right, bottom };
      }),
    );
    for (const band of bandBoxes) {
      const left = Math.max(band.left, bubbleBox.x);
      const right = Math.min(band.right, bubbleBox.x + bubbleBox.width);
      const top = Math.max(band.top, bubbleBox.y);
      const bottom = Math.min(band.bottom, bubbleBox.y + bubbleBox.height);
      if (right <= left || bottom <= top) {
        continue;
      }
      const onTop = await page.evaluate(
        ({ x, y }) => {
          const bubbles = document.querySelectorAll(
            'section[aria-labelledby="who-for-title"] .deco-bubble',
          );
          const bubble = [...bubbles].find((node) => node.textContent?.includes("sit with you"));
          const hit = document.elementFromPoint(x, y);
          return Boolean(bubble && hit && (bubble === hit || bubble.contains(hit)));
        },
        { x: (left + right) / 2, y: bottom - 2 },
      );
      expect(onTop, "marquee paints over the bubble").toBe(true);
    }

    // Keep the bubble out of the page gutter (item 3, round 2).
    expect(bubbleBox.x).toBeGreaterThanOrEqual(16);
    expect(bubbleBox.x + bubbleBox.width).toBeLessThanOrEqual(width - 16);
  });
}

/** Item 7: FAQ Eri click rotates its line. */
test("@landing FAQ Eri click rotates its line", async ({ page }) => {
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
