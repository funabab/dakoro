import { expect, type Page, test } from "@playwright/test";

/**
 * The owner's text-wrap rule (2026-11-29): no block of two or more lines may
 * end on a single word. The design system sets balance on headings and short
 * centred text, and pretty on paragraphs; this checks the result in Chrome,
 * not only the CSS.
 */
async function orphanLines(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const problems: string[] = [];
    const blocks = [
      ...document.querySelectorAll<HTMLElement>(
        "h1,h2,h3,h4,h5,h6,p,li,dd,button,.tooltip,.popover",
      ),
    ];
    for (const element of blocks) {
      const style = getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden") continue;
      // Tilted decorative cards and rotated bands rotate every word, so their
      // tops are not line numbers. Their copy is short and centred.
      let node2: HTMLElement | null = element;
      let tilted = false;
      for (let level = 0; level < 4 && node2; level++) {
        const look = getComputedStyle(node2);
        if (look.transform !== "none" || look.rotate !== "none") tilted = true;
        node2 = node2.parentElement;
      }
      if (tilted) continue;
      if (element.closest('[aria-hidden="true"]')) continue;
      // The scrolling marquee repeats its phrase and moves sideways; it is
      // decoration, not a text block that can be balanced.
      if (element.closest('[class*="marquee"]')) continue;
      if (!["balance", "pretty"].includes(style.textWrap)) continue;
      // Only leaf blocks: a card that holds a heading and a paragraph has
      // those checked on their own.
      if (element.querySelector("p,li,dd,h1,h2,h3,h4,h5,h6,button")) continue;

      const words: { top: number; word: string }[] = [];
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode as Text;
        if (node.parentElement?.closest('[aria-hidden="true"], .sr-only')) continue;
        const text = node.textContent ?? "";
        for (const match of text.matchAll(/\S+/g)) {
          const range = document.createRange();
          range.setStart(node, match.index ?? 0);
          range.setEnd(node, (match.index ?? 0) + match[0].length);
          const box = range.getBoundingClientRect();
          if (box.width > 0 && box.height > 0) {
            words.push({ top: Math.round(box.top), word: match[0] });
          }
        }
      }
      if (words.length < 3) continue;

      const lines = new Map<number, string[]>();
      for (const { top, word } of words) {
        const line = lines.get(top) ?? [];
        line.push(word);
        lines.set(top, line);
      }
      const tops = [...lines.keys()].sort((a, b) => a - b);
      if (tops.length < 2) continue;
      const last = lines.get(tops[tops.length - 1] ?? 0) ?? [];
      if (last.length === 1) {
        problems.push(`"${(element.textContent ?? "").trim().slice(0, 90)}" → ${last[0]}`);
      }
    }
    return problems;
  });
}

async function expectNoOrphans(page: Page, where: string) {
  const problems = await orphanLines(page);
  expect(problems, `${where}: text ends on a single word`).toEqual([]);
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 1024, height: 800 },
  { width: 390, height: 844 },
  { width: 360, height: 800 },
] as const) {
  test(`@layout no line ends on one word at ${viewport.width}`, async ({ page }) => {
    await page.setViewportSize(viewport);

    // The landing page: hero, sections, FAQ and footer.
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await expectNoOrphans(page, "landing");

    // The empty routines page and its one line.
    await page.goto("/app?fakeChecks=all-ok&fakeSession=done");
    await page.getByRole("button", { name: "Continue as guest" }).click();
    await expect(page.locator("#buddy-title")).toBeVisible();
    await expectNoOrphans(page, "Buddy setup");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.locator("#dash-title")).toBeVisible();
    await expectNoOrphans(page, "dashboard, first visit");

    // The setup modal, then a tip opened inside it.
    if (viewport.width <= 860) {
      await page.getByRole("button", { name: "Menu" }).click();
      await page
        .getByRole("dialog", { name: "Menu" })
        .getByRole("button", { name: "Start session" })
        .click();
    } else {
      await page
        .getByRole("complementary", { name: "App" })
        .getByRole("button", { name: "Start session" })
        .click();
    }
    const dialog = page.getByRole("dialog", { name: "Start a session" });
    await expect(dialog).toBeVisible();
    await expectNoOrphans(page, "setup modal");
    await dialog.getByRole("button", { name: "About Where" }).hover();
    await expect(page.locator(".tooltip").last()).toBeVisible();
    await expectNoOrphans(page, "info tip");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);

    // The session screens: intro with a tip open, share, watching, a nudge
    // and the ended placeholder, on the session fakes.
    await page
      .getByRole("textbox", { name: "What are you trying to get done?" })
      .fill("Pay the electricity bill and sort out the meter reading before Friday");
    await page.waitForFunction(
      () => (document.querySelector(".watch__names")?.children.length ?? 0) > 0,
    );
    // Focused mode nudges after a second off task, so the nudge copy is shown.
    await page.getByRole("button", { name: "Mode: Relaxed" }).click();
    await page.getByRole("menuitemradio", { name: /Focused/ }).click();
    await page.locator(".composer").getByRole("button", { name: "Start session" }).click();
    await expect(page.locator(".ses")).toBeVisible();
    await expect(page.getByText(/What's your plan\?/)).toBeVisible();
    await expectNoOrphans(page, "session intro");
    await page.getByRole("button", { name: "About your plan" }).hover();
    await expect(page.locator(".tooltip").last()).toBeVisible();
    await expectNoOrphans(page, "session tip");
    await page.getByRole("button", { name: "Skip" }).click();
    await expect(page.getByRole("button", { name: "Share screen" })).toBeVisible();
    await expectNoOrphans(page, "session share");
    await page.getByRole("button", { name: "Share screen" }).click();
    await expect(page.getByRole("button", { name: "Open Buddy window" })).toBeVisible();
    await expectNoOrphans(page, "session watching");
    await page.evaluate(() => window.__sessionFake?.emitFrame("off-task"));
    await page.waitForTimeout(1150);
    await page.evaluate(() => window.__sessionFake?.emitFrame("off-task"));
    await expect(page.getByText("Looks like you've drifted. Still on it?")).toBeVisible();
    await expectNoOrphans(page, "session nudge");
    await page.evaluate(() => window.__sessionFake?.emitFrame("on-task"));
    await page.evaluate(() => window.__sessionFake?.emitShareStopped());
    await expect(page.getByText("You did it. Bill paid.")).toBeVisible();
    await expectNoOrphans(page, "session ended");
    await page.getByRole("button", { name: "Done" }).click();
    await expect(
      page.getByText("This session is saved in this browser only. Sign in to keep it."),
    ).toBeVisible();
    await expectNoOrphans(page, "session guest");
    await page.getByRole("button", { name: "Not now" }).click();
    await expect(page.locator("#dash-title")).toBeVisible();

    // The speech step's title and line.
    await page.goto("/app?fakeChecks=speech-only");
    await expect(page.locator("#speech-title")).toBeVisible();
    await expectNoOrphans(page, "speech step");
  });
}
