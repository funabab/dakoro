import { expect, type Page, test } from "@playwright/test";

/**
 * Every overlay on this branch, by name: the preview address that shows
 * it, how many info tips it must hold at least, and for the drawer the
 * button that opens it. An overlay with no tips today is still listed,
 * so a tip added to it later is checked without touching this file.
 */
const OVERLAYS: readonly { name: string; query: string; atLeast: number; open?: string }[] = [
  { name: "start session", query: "modal=typed", atLeast: 4 },
  // No goal yet, so no "Watching for" line and its tip.
  { name: "new routine", query: "page=routines&editor=new", atLeast: 7 },
  { name: "edit routine", query: "page=routines&editor=edit", atLeast: 8 },
  { name: "routine created", query: "page=routines&dialog=created", atLeast: 1 },
  { name: "delete routine", query: "page=routines&dialog=delete", atLeast: 0 },
  { name: "avatar picker", query: "page=settings&section=buddy&picker=avatar", atLeast: 0 },
  { name: "voice picker", query: "page=settings&section=buddy&picker=voice", atLeast: 0 },
  { name: "time zone picker", query: "page=settings&section=time-zone&picker=zone", atLeast: 0 },
  { name: "delete account", query: "page=settings&section=account&confirm=delete", atLeast: 0 },
  { name: "session record", query: "page=activity&open=h-cover", atLeast: 1 },
  { name: "award detail", query: "page=achievements&award_open=anchored", atLeast: 1 },
  { name: "phone drawer", query: "", atLeast: 1, open: "Menu" },
];

const INSIDE = "[role=dialog] .info-tip, [role=alertdialog] .info-tip";

/**
 * Puts the tips' layer first in the page, before the overlay. That is
 * the order in the real app (a page's tips exist before a modal is
 * opened over them) and the one that hid tips behind modals when both
 * shared a z-index.
 */
async function worstOrder(page: Page) {
  await page.evaluate(() => {
    const layer = document.querySelector("body > .info-tip-layer") ?? document.createElement("div");
    layer.className = "info-tip-layer";
    layer.setAttribute("data-react-aria-top-layer", "true");
    document.body.prepend(layer);
  });
}

/** What is drawn at the open tip's centre, and whether that is the tip. */
async function tipOnTop(page: Page) {
  return page.evaluate(() => {
    const tip = document.querySelector<HTMLElement>(".info-tip__text");
    if (!tip) return { onTop: false, found: "no tip" };
    const box = tip.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return {
      onTop: Boolean(hit && tip.contains(hit)),
      found: hit ? `${hit.tagName.toLowerCase()}.${hit.className}` : "nothing",
    };
  });
}

/**
 * Owner rule: a tip always opens above whatever it was opened from. For
 * every overlay, every tip inside it is opened and the element at the
 * tip's centre must be the tip itself. Run with a mouse (the tooltip) at
 * both widths and with touch (the popover) at 390, in light and dark.
 */
for (const scheme of ["light", "dark"] as const) {
  for (const { width, touch } of [
    { width: 1440, touch: false },
    { width: 390, touch: false },
    { width: 390, touch: true },
  ]) {
    const how = touch ? "tapped" : "hovered";
    test(`info tips open above every overlay: ${width}px, ${how}, ${scheme}`, async ({
      browser,
    }) => {
      test.setTimeout(240_000);
      const context = await browser.newContext({
        viewport: { width, height: width < 600 ? 844 : 900 },
        colorScheme: scheme,
        hasTouch: touch,
        isMobile: touch,
        reducedMotion: "reduce",
      });
      const page = await context.newPage();
      let opened = 0;
      for (const overlay of OVERLAYS) {
        // The drawer only exists where the sidebar is folded away.
        if (overlay.open && width > 600) continue;
        await page.goto(`/preview/onboarding?chrome=0&screen=shell&state=full&${overlay.query}`);
        await expect(page.locator(".page__title, .dash").first()).toBeAttached();
        await page.evaluate(() => document.fonts.ready);
        if (overlay.open) {
          const trigger = page.getByRole("button", { name: overlay.open, exact: true });
          await (touch ? trigger.tap() : trigger.click());
        }
        await expect(
          page.locator("[role=dialog], [role=alertdialog]").first(),
          `${overlay.name} is open`,
        ).toBeVisible();
        await worstOrder(page);

        const tips = page.locator(INSIDE);
        const count = await tips.count();
        expect(count, `${overlay.name} holds its tips`).toBeGreaterThanOrEqual(overlay.atLeast);
        for (let index = 0; index < count; index++) {
          const button = tips.nth(index);
          if (!(await button.isVisible())) continue;
          const about = `${overlay.name}: ${await button.getAttribute("aria-label")}`;
          // Mid-screen, clear of the editor's sticky footer on phones.
          await button.evaluate((element) => element.scrollIntoView({ block: "center" }));
          if (touch) {
            await button.tap();
          } else {
            const box = await button.boundingBox();
            if (!box) continue;
            await page.mouse.move(2, 2);
            await page.mouse.move(box.x - 30, box.y + 30);
            await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 6 });
          }
          const tip = page.locator(".info-tip__text");
          await expect(tip, `${about} opens`).toBeVisible();
          await expect
            .poll(async () => (await tipOnTop(page)).onTop, {
              message: `${about} is covered by ${(await tipOnTop(page)).found}`,
              timeout: 2000,
            })
            .toBe(true);
          opened += 1;
          // Close it: Escape for the popover, the pointer leaving for the tooltip.
          if (touch) await page.keyboard.press("Escape");
          else await page.mouse.move(2, 2);
          await expect(tip, `${about} closes`).toBeHidden();
          await expect(
            page.locator("[role=dialog], [role=alertdialog]").first(),
            `${overlay.name} stays open after its tip closes`,
          ).toBeVisible();
        }
      }
      expect(opened).toBeGreaterThanOrEqual(width > 600 ? 20 : 21);
      await context.close();
    });
  }
}
