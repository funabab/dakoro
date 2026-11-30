import { expect, type Page, test } from "@playwright/test";

test.use({ viewport: { width: 1440, height: 900 } });

const PILL = ".play-pill";
const MEDIA = ".hero-media";

function need<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) {
    throw new Error(`missing ${what}`);
  }
  return value;
}

async function scrollSettled(page: Page, y: number) {
  await page.evaluate((to) => window.scrollTo(0, to), y);
  await page.waitForFunction((to) => Math.abs(window.scrollY - to) < 2, y);
  // Let the pill's scroll recheck (rAF) plus React state land.
  await page.waitForTimeout(150);
}

/** Centre of the pill in CSS px. */
async function pillCentre(page: Page) {
  return page.locator(PILL).evaluate((node) => {
    const r = node.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
}

async function heroRange(page: Page) {
  return page.evaluate(() => {
    const hero = document.querySelector<HTMLElement>(".hero");
    if (!hero) {
      throw new Error("missing .hero");
    }
    return hero.offsetHeight - window.innerHeight;
  });
}

async function expectPillOnPointer(page: Page, x: number, y: number) {
  await expect(page.locator(PILL)).toHaveAttribute("data-visible", "true");
  await expect.poll(() => pillCentre(page), { timeout: 2_000 }).not.toBeNull();
  const centre = need(await pillCentre(page), "pill centre");
  expect(Math.abs(centre.x - x), "pill centre x within 1px").toBeLessThanOrEqual(1);
  expect(Math.abs(centre.y - y), "pill centre y within 1px").toBeLessThanOrEqual(1);
  const cursor = await page.locator(MEDIA).evaluate((node) => getComputedStyle(node).cursor);
  expect(cursor, "cursor over the window").toBe("none");
}

test("@landing the play pill follows the pointer at rest, mid-grow and full bleed", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator(".hero")).toHaveAttribute("data-measured", "true");

  // At rest: the window is the slot inside the headline.
  const slot = page.locator(".hero-window-slot:visible");
  await expect(slot).toBeVisible();
  const rest = need(await slot.boundingBox(), "resting window box");
  const restX = rest.x + rest.width / 2;
  const restY = rest.y + rest.height / 2;
  await page.mouse.move(restX, restY);
  await expectPillOnPointer(page, restX, restY);

  // Mid-grow: the window grows under the scroll; move onto it again.
  const range = await heroRange(page);
  await scrollSettled(page, range * 0.35);
  const mid = await page.evaluate(() => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const spots: Array<readonly [number, number]> = [
      [w / 2, h / 2],
      [w / 2, h * 0.35],
      [w / 2, h * 0.65],
      [w * 0.3, h / 2],
      [w * 0.7, h / 2],
    ];
    for (const [x, y] of spots) {
      const el = document.elementFromPoint(x, y);
      if (el instanceof Element && el.closest(".hero-media")) {
        return { x, y };
      }
    }
    return null;
  });
  const midPoint = need(mid, "a point inside the grown window");
  await page.mouse.move(midPoint.x - 30, midPoint.y);
  await page.mouse.move(midPoint.x, midPoint.y);
  await expectPillOnPointer(page, midPoint.x, midPoint.y);

  // Full bleed: the window fills the stage; the viewport centre is inside.
  await scrollSettled(page, range * 0.8);
  await page.mouse.move(720, 450);
  await expectPillOnPointer(page, 720, 450);
});

test("@landing outside the window the pill disappears and the illustrated cursor returns", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator(".hero")).toHaveAttribute("data-measured", "true");

  const slot = page.locator(".hero-window-slot:visible");
  const rest = need(await slot.boundingBox(), "resting window box");
  await page.mouse.move(rest.x + rest.width / 2, rest.y + rest.height / 2);
  await expect(page.locator(PILL)).toHaveAttribute("data-visible", "true");

  // Onto the fixed nav wordmark: outside the play region entirely.
  const markBox = need(await page.locator(".nav-wordmark").boundingBox(), "nav wordmark box");
  const nx = markBox.x + markBox.width / 2;
  const ny = markBox.y + markBox.height / 2;
  await page.mouse.move(nx, ny);
  await expect(page.locator(PILL)).toHaveAttribute("data-visible", "false");
  const outside = await page.evaluate(
    ([px, py]) => {
      const el = document.elementFromPoint(px, py);
      return el instanceof Element ? getComputedStyle(el).cursor : null;
    },
    [nx, ny] as const,
  );
  expect(outside, "cursor outside the window").not.toBe("none");
  expect(outside, "cursor outside the window").toContain("url(");
});

test("@landing the pill appears when the window grows under a stationary pointer", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator(".hero")).toHaveAttribute("data-measured", "true");

  // Park the pointer below the resting window: over the stage, outside play.
  const slot = page.locator(".hero-window-slot:visible");
  const rest = need(await slot.boundingBox(), "resting window box");
  const x = rest.x + rest.width / 2;
  const y = Math.min(rest.y + rest.height / 2 + 220, 850);
  await page.mouse.move(x, y);
  await expect(page.locator(PILL)).toHaveAttribute("data-visible", "false");

  // Scroll without touching the mouse: growth must pick the pill up.
  const range = await heroRange(page);
  let shown = false;
  for (const yTo of [0.1, 0.2, 0.3, 0.4, 0.5].map((f) => range * f)) {
    await scrollSettled(page, yTo);
    if ((await page.locator(PILL).getAttribute("data-visible")) === "true") {
      shown = true;
      break;
    }
  }
  expect(shown, "pill picked up by growth under a stationary pointer").toBe(true);
  await expectPillOnPointer(page, x, y);
});

test.describe("coarse pointers", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("@landing static corner chip, never the pill", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".hero")).toHaveAttribute("data-measured", "true");
    await expect(page.locator(".hero-chip:visible")).toBeVisible();
    const slot = page.locator(".hero-window-slot:visible");
    const box = need(await slot.boundingBox(), "phone window box");
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator(".film-panel")).toBeVisible();
    await expect(page.locator(PILL)).toHaveAttribute("data-visible", "false");
  });
});

test("@landing a fast scroll flings the pill away instead of leaving it stale", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator(".hero")).toHaveAttribute("data-measured", "true");
  const range = await heroRange(page);
  await scrollSettled(page, range * 0.8);
  await page.mouse.move(720, 450);
  await expect(page.locator(PILL)).toHaveAttribute("data-visible", "true");

  // Fling past the hero without moving the mouse: the pill must go away.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(page.locator(PILL)).toHaveAttribute("data-visible", "false");
});
