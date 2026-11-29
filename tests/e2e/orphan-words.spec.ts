import { expect, type Page, test } from "@playwright/test";

const APP = "/preview/onboarding?chrome=0&";

/** The key screens, by name: empty states, onboarding steps, dialogs and the landing. */
const SCREENS: Record<string, string> = {
  "sign-in": `${APP}screen=sign-in`,
  "sign-in, pop-up blocked": `${APP}screen=sign-in&state=popup-blocked`,
  "sign-in, network error": `${APP}screen=sign-in&state=network`,
  "switch on Chrome's AI": `${APP}screen=prompt-api&state=missing`,
  "can't run: storage": `${APP}screen=cannot-run&state=storage`,
  "can't run: hardware": `${APP}screen=cannot-run&state=hardware`,
  "can't run: unknown": `${APP}screen=cannot-run&state=unknown`,
  "gemini nano step": `${APP}screen=nano&state=before`,
  "gemini nano done": `${APP}screen=nano&state=done`,
  "voice step": `${APP}screen=voice&state=before`,
  "speech step": `${APP}screen=speech&state=before`,
  "speech failed": `${APP}screen=speech&state=failed`,
  "buddy step": `${APP}screen=buddy`,
  dashboard: `${APP}screen=shell&state=full`,
  "empty dashboard": `${APP}screen=shell&state=empty`,
  "guest dashboard, notifications off": `${APP}screen=shell&state=empty&notify=off`,
  activity: `${APP}screen=shell&state=full&page=activity`,
  "no activity": `${APP}screen=shell&state=empty&page=activity`,
  "session record": `${APP}screen=shell&state=full&page=activity&open=h-not`,
  achievements: `${APP}screen=shell&state=full&page=achievements`,
  "achievements, nothing earned": `${APP}screen=shell&state=empty&page=achievements`,
  "award detail": `${APP}screen=shell&state=full&page=achievements&award_open=anchored`,
  "award celebration": `${APP}screen=shell&state=full&moment=many-open`,
  "start session dialog": `${APP}screen=shell&state=full&modal=typed`,
  routines: `${APP}screen=shell&state=full&page=routines`,
  "no routines": `${APP}screen=shell&state=full&page=routines&routines=empty`,
  "routine editor": `${APP}screen=shell&state=full&page=routines&editor=edit`,
  "routine created": `${APP}screen=shell&state=full&page=routines&dialog=created`,
  "delete routine": `${APP}screen=shell&state=full&page=routines&dialog=delete`,
  "settings: time zone": `${APP}screen=shell&state=full&page=settings&section=time-zone`,
  "settings: models": `${APP}screen=shell&state=full&page=settings&section=models`,
  "settings: account": `${APP}screen=shell&state=full&page=settings&section=account`,
  "delete account": `${APP}screen=shell&state=full&page=settings&section=account&confirm=delete`,
  "time zone picker": `${APP}screen=shell&state=full&page=settings&section=time-zone&picker=zone`,
  landing: "/",
};

/** The screens whose info tips are opened and checked too. */
const WITH_TIPS = new Set(["start session dialog", "routine editor", "settings: models"]);

interface Orphan {
  text: string;
  last: string;
}

/**
 * Every visible block of running text with two or more lines whose last
 * line holds one word. Two cases can't be set any better and don't
 * count: a block of three words or fewer, and a last word that wouldn't
 * fit on a line with the word before it (two long words in a narrow
 * column).
 */
async function orphans(page: Page, within = "body"): Promise<Orphan[]> {
  return page.evaluate((scope) => {
    const found: { text: string; last: string }[] = [];
    const root = document.querySelector(scope);
    if (!root) return found;
    type Word = { word: string; top: number; width: number };
    /**
     * The words of a block, in order, or null when it isn't running text
     * (it holds another block, or lays its children out as flex or grid
     * items). A chip, button or icon set in the line counts as one word.
     */
    const read = (element: Element, words: Word[]): Word[] | null => {
      for (const node of element.childNodes) {
        if (node instanceof Text) {
          for (const match of (node.textContent ?? "").matchAll(/\S+/g)) {
            const range = document.createRange();
            range.setStart(node, match.index);
            range.setEnd(node, match.index + match[0].length);
            const box = range.getBoundingClientRect();
            if (box.width > 0) {
              words.push({ word: match[0], top: box.top + box.height / 2, width: box.width });
            }
          }
          continue;
        }
        if (!(node instanceof Element) || node.tagName === "BR") continue;
        const style = getComputedStyle(node);
        if (style.display === "none" || style.position === "absolute") continue;
        if (style.display === "inline" || style.display === "contents") {
          if (!read(node, words)) return null;
        } else if (style.display.startsWith("inline")) {
          const box = node.getBoundingClientRect();
          words.push({ word: "(inline box)", top: box.top + box.height / 2, width: box.width });
        } else {
          return null;
        }
      }
      return words;
    };
    for (const block of root.querySelectorAll<HTMLElement>("*")) {
      const style = getComputedStyle(block);
      if (style.display === "inline" || style.display === "contents") continue;
      if (/flex|grid/.test(style.display) && block.childElementCount > 0) continue;
      if (![...block.childNodes].some((node) => node instanceof Text && node.textContent?.trim())) {
        continue;
      }
      if (!block.checkVisibility({ visibilityProperty: true })) continue;
      if (block.closest("[aria-hidden=true], [data-orphans=ignore]")) continue;
      if (style.whiteSpace === "nowrap" || style.textWrapMode === "nowrap") continue;
      const words = read(block, []);
      if (!words) continue;
      // Three words on two lines always leave one line with a single word.
      if (words.length < 4) continue;
      const lines: Word[][] = [];
      for (const word of words) {
        const line = lines.at(-1);
        const first = line?.[0];
        if (line && first && Math.abs(first.top - word.top) < 4) line.push(word);
        else lines.push([word]);
      }
      const last = lines.at(-1);
      const only = last?.[0];
      if (lines.length < 2 || !last || !only || last.length !== 1) continue;
      const before = lines.at(-2)?.at(-1);
      const room =
        block.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const space = parseFloat(style.fontSize) * 0.3;
      if (before && before.width + space + only.width > room) continue;
      found.push({
        text: (block.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 90),
        last: only.word,
      });
    }
    return found;
  }, within);
}

/**
 * Owner rule: no block of text ends on a line with a single word in it.
 * Checked on the key screens at four widths, with tips opened on the
 * screens that have the most of them.
 */
for (const width of [1440, 1024, 390, 360]) {
  test(`no text ends on an orphan word at ${width}px`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    let blocks = 0;
    for (const [name, address] of Object.entries(SCREENS)) {
      await page.goto(address);
      await expect(page.locator("h1").first()).toBeAttached();
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(300);
      // Tilted and moving text is measured upright: a transform never changes where lines break.
      await page.addStyleTag({
        content: "* { rotate: none !important; transform: none !important; }",
      });
      for (const orphan of await orphans(page)) {
        expect.soft(orphan.last, `${name} at ${width}: "${orphan.text}" ends on one word`).toBe("");
      }
      blocks += await page.locator("p, h1, h2, h3, li").count();
      if (!WITH_TIPS.has(name)) continue;
      const tips = page.locator(
        (await page.locator("[role=dialog] .info-tip").count()) > 0
          ? "[role=dialog] .info-tip"
          : ".page .info-tip",
      );
      for (let index = 0; index < (await tips.count()); index++) {
        const button = tips.nth(index);
        if (!(await button.isVisible())) continue;
        await button.evaluate((element) => element.scrollIntoView({ block: "center" }));
        const box = await button.boundingBox();
        if (!box) continue;
        await page.mouse.move(2, 2);
        await page.mouse.move(box.x - 30, box.y + 30);
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 6 });
        await expect(page.locator(".info-tip__text")).toBeVisible();
        const about = await button.getAttribute("aria-label");
        for (const orphan of await orphans(page, ".info-tip-layer:has(.info-tip__text)")) {
          expect
            .soft(
              orphan.last,
              `${name} at ${width}, tip ${about}: "${orphan.text}" ends on one word`,
            )
            .toBe("");
        }
        await page.mouse.move(2, 2);
        await expect(page.locator(".info-tip__text")).toBeHidden();
      }
    }
    expect(blocks).toBeGreaterThan(100);
  });
}
