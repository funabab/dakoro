import { expect, test } from "@playwright/test";

/** Every preview screen that shows an info tip, by name. */
const SCREENS: Record<string, string> = {
  dashboard: "screen=shell&state=full",
  "dashboard as a guest": "screen=shell&state=empty&notify=off",
  "start session dialog": "screen=shell&state=full&modal=typed",
  "gemini nano step": "screen=nano&state=before",
  "speech step": "screen=speech&state=before",
  "buddy step": "screen=buddy",
  routines: "screen=shell&state=full&page=routines",
  "routine editor": "screen=shell&state=full&page=routines&editor=edit",
  "routine created": "screen=shell&state=full&page=routines&dialog=created",
  "settings: time zone": "screen=shell&state=full&page=settings&section=time-zone",
  "settings: you and buddy": "screen=shell&state=full&page=settings&section=buddy",
  "settings: session defaults": "screen=shell&state=full&page=settings&section=sessions",
  "settings: notifications": "screen=shell&state=full&page=settings&section=notifications",
  "settings: models": "screen=shell&state=full&page=settings&section=models",
  activity: "screen=shell&state=full&page=activity",
  "session record": "screen=shell&state=full&page=activity&open=h-cover",
  achievements: "screen=shell&state=full&page=achievements",
  "award detail": "screen=shell&state=full&page=achievements&award_open=anchored",
};

/**
 * Owner rule: the (i) is centred on its label, centre to centre within
 * 1px, at every label size. The label is whatever sits before the button
 * in the same row: its text, and any icon that comes with it.
 */
for (const width of [1440, 390]) {
  test(`info tips are centred on their labels at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
    let measured = 0;
    for (const [name, query] of Object.entries(SCREENS)) {
      await page.goto(`/preview/onboarding?chrome=0&${query}`);
      await expect(page.locator(".info-tip").first()).toBeAttached();
      await page.evaluate(() => document.fonts.ready);
      const tips = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>(".info-tip")]
          // The one beside Buddy's big avatar follows a picture, not a label.
          .filter((button) => button.offsetParent && !button.closest(".buddy-step__look"))
          .map((button) => {
            const row = button.parentElement as HTMLElement;
            // The label is the nearest thing before the button that is drawn:
            // its text, or the element holding it (never a screen-reader-only one).
            let before = button.previousSibling;
            while (
              before &&
              ((before.nodeType === Node.TEXT_NODE && !before.textContent?.trim()) ||
                (before instanceof HTMLElement && getComputedStyle(before).position === "absolute"))
            ) {
              before = before.previousSibling;
            }
            const label = document.createRange();
            label.selectNodeContents(before as Node);
            const text = label.getBoundingClientRect();
            const icon = (button.querySelector("svg") as SVGElement).getBoundingClientRect();
            return {
              about: button.getAttribute("aria-label"),
              off: icon.top + icon.height / 2 - (text.top + text.height / 2),
              display: getComputedStyle(row).display,
            };
          }),
      );
      for (const tip of tips) {
        expect.soft(tip.display, `${name}: ${tip.about} sits in a flex row`).toMatch(/flex/);
        expect
          .soft(Math.abs(tip.off), `${name}: ${tip.about} is ${tip.off}px off centre`)
          .toBeLessThanOrEqual(1);
      }
      measured += tips.length;
    }
    expect(measured).toBeGreaterThan(30);
  });
}
