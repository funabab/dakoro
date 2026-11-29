import { expect, test } from "@playwright/test";

/** Every screen that holds a group of choices, by name. */
const SCREENS: Record<string, string> = {
  dashboard: "screen=shell&state=full",
  "start session dialog": "screen=shell&state=full&modal=typed",
  "buddy step": "screen=buddy",
  "routine editor": "screen=shell&state=full&page=routines&editor=edit",
  "routine editor, custom repeat": "screen=shell&state=full&page=routines&editor=custom",
  "settings: appearance": "screen=shell&state=full&page=settings&section=appearance",
  "settings: you and buddy": "screen=shell&state=full&page=settings&section=buddy",
  "settings: session defaults": "screen=shell&state=full&page=settings&section=sessions",
  "settings: models": "screen=shell&state=full&page=settings&section=models",
  "avatar picker": "screen=shell&state=full&page=settings&section=buddy&picker=avatar",
  activity: "screen=shell&state=full&page=activity",
};

/**
 * Owner rule (2026-11-29): the buttons of a choice group never touch
 * while each keeps its own rounded corners. A group is either the
 * segmented control (one track, borderless segments, a pill on the
 * chosen one) or separate chips with a clear gap. Measured on every
 * group, at both widths.
 */
for (const width of [1440, 390]) {
  test(`choice groups are a segmented control or chips with a gap at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
    let groups = 0;
    for (const [name, query] of Object.entries(SCREENS)) {
      await page.goto(`/preview/onboarding?chrome=0&${query}`);
      await expect(page.locator("h1").first()).toBeAttached();
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(300);
      const found = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>(".toggle-button-group")].map((group) => {
          const buttons = [...group.querySelectorAll<HTMLElement>(".toggle-button")].filter(
            (button) => button.offsetParent !== null,
          );
          const boxes = buttons.map((button) => button.getBoundingClientRect());
          // The smallest space between neighbours on the same line.
          let gap = Number.POSITIVE_INFINITY;
          for (let index = 1; index < boxes.length; index++) {
            const [before, after] = [boxes[index - 1], boxes[index]];
            if (!before || !after || Math.abs(before.top - after.top) > 2) continue;
            gap = Math.min(gap, after.left - before.right);
          }
          const seg = group.closest<HTMLElement>(".seg");
          const first = buttons[0];
          return {
            label: group.getAttribute("aria-label") ?? "",
            segmented: Boolean(seg),
            gap: Number.isFinite(gap) ? Math.round(gap * 10) / 10 : null,
            ownBorder: first ? Number.parseFloat(getComputedStyle(first).borderTopWidth) : 0,
            pill: seg ? Boolean(seg.querySelector(".seg__pill[data-on]")) : false,
            heights: [...new Set(boxes.map((box) => Math.round(box.height)))],
          };
        }),
      );
      for (const group of found) {
        groups += 1;
        const what = `${name} at ${width}: "${group.label}"`;
        if (group.segmented) {
          expect.soft(group.ownBorder, `${what} segments have no border of their own`).toBe(0);
          expect.soft(group.pill, `${what} marks the chosen segment with the pill`).toBe(true);
          expect.soft(group.heights, `${what} segments share one height`).toHaveLength(1);
        } else if (group.gap !== null) {
          expect.soft(group.gap, `${what} chips are apart`).toBeGreaterThanOrEqual(4);
        }
      }
    }
    expect(groups).toBeGreaterThan(10);
  });
}

test("the segmented control moves with the arrow keys and slides its pill", async ({ page }) => {
  await page.goto("/preview/onboarding?chrome=0&screen=shell&state=full&page=activity");
  const group = page.getByRole("radiogroup", { name: "Show" });
  await expect(group).toBeVisible();
  const pill = page.locator(".act__filter .seg__pill");
  const at = async () => (await pill.boundingBox())?.x ?? 0;
  const start = await at();
  await group.getByRole("radio", { name: "All" }).focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Space");
  await expect(group.getByRole("radio", { name: "Sessions" })).toBeChecked();
  await page.waitForTimeout(400);
  expect(await at()).toBeGreaterThan(start);
  const box = await pill.boundingBox();
  const chosen = await group.getByRole("radio", { name: "Sessions" }).boundingBox();
  expect(Math.abs((box?.x ?? 0) - (chosen?.x ?? 0))).toBeLessThanOrEqual(1);
  expect(Math.abs((box?.width ?? 0) - (chosen?.width ?? 0))).toBeLessThanOrEqual(1);
});
