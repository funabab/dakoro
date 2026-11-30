import { expect, type Page, test } from "@playwright/test";

/** The parts of the download composition whose boxes must never move. */
const PARTS = {
  composition: ".dlc",
  title: '[data-part="title"]',
  hint: '[data-part="hint"]',
  trail: '[data-part="trail"]',
  slot: '[data-part="slot"]',
  note: '[data-part="note"]',
} as const;

type Box = { x: number; y: number; width: number; height: number };
type Boxes = Record<keyof typeof PARTS, Box>;

/** Release a `holdAtStart` fake download once the phase under test is measured. */
async function releaseFakeDownload(page: Page) {
  await page.evaluate(() => window.__fakeDownload?.release());
}

async function partBoxes(page: Page): Promise<Boxes> {
  return page.evaluate((selectors: Record<string, string>) => {
    const boxes: Record<string, Box> = {};
    for (const [name, selector] of Object.entries(selectors)) {
      const element = document.querySelector(selector);
      if (!element) throw new Error(`The download is missing ${selector}.`);
      const rect = element.getBoundingClientRect();
      boxes[name] = { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    }
    return boxes as Boxes;
  }, PARTS);
}

function expectSameBoxes(before: Boxes, after: Boxes, phase: string) {
  for (const part of Object.keys(PARTS) as (keyof Boxes)[]) {
    for (const edge of ["x", "y", "width", "height"] as const) {
      expect(
        Math.abs(before[part][edge] - after[part][edge]),
        `${part}.${edge} moved during ${phase}`,
      ).toBeLessThanOrEqual(0.5);
    }
  }
}

async function openNanoStep(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.goto("/app?fakeChecks=slowDownloadsHeld");
  await page.getByRole("button", { name: "Continue as guest" }).click();
  await expect(page).toHaveURL(/\/app\/onboarding\/nano-download\?fakeChecks=slowDownloadsHeld$/);
  await expect(page.getByRole("heading", { name: "Gemini Nano" })).toBeVisible();
  // Let the display font settle, so the page-load swap cannot look like a jump.
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
}

const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const;

for (const viewport of VIEWPORTS) {
  test(`@onboarding the Nano download never moves a box at ${viewport.width}`, async ({ page }) => {
    await openNanoStep(page, viewport.width, viewport.height);

    const before = await partBoxes(page);

    const bar = page.getByRole("progressbar", { name: "Gemini Nano download" });
    await page.getByRole("button", { name: "Download" }).click();

    // Starting: the spinner owns the slot and Chrome has reported no number.
    // The fake holds this phase until the test releases it, so a loaded run
    // cannot skip past it between two polls.
    await expect(page.locator(".dl__wait[data-on]")).toBeVisible();
    const starting = await partBoxes(page);
    await releaseFakeDownload(page);

    // Downloading: the number replaces the spinner in the same box.
    await expect(bar).toHaveAttribute("aria-valuenow", /.+/);
    const downloading = await partBoxes(page);
    expect(await page.locator(".dl__digit").count()).toBe(3);

    // Done: Continue replaces the number, again in the same box.
    await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();
    const done = await partBoxes(page);

    expectSameBoxes(before, starting, "starting");
    expectSameBoxes(before, downloading, "downloading");
    expectSameBoxes(before, done, "done");
  });
}

test("@onboarding a stopped download keeps its composition and offers Try again", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/app?fakeChecks=errorMidDownload");
  await page.getByRole("button", { name: "Continue as guest" }).click();
  await expect(page.getByRole("heading", { name: "Gemini Nano" })).toBeVisible();

  const before = await partBoxes(page);
  await page.getByRole("button", { name: "Download" }).click();

  await expect(page.getByRole("alert")).toHaveText("fake download failed");
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  expectSameBoxes(before, await partBoxes(page), "error");
});

test("@onboarding every onboarding step focuses the heading it lands on", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/app?fakeChecks=slowDownloadsHeld");
  await page.getByRole("button", { name: "Continue as guest" }).click();

  // The gate redirect lands on a mounted screen, so the screen itself has to
  // make its heading focusable for the focus move to land. These are the real
  // screens and their real headings, not the gate test's stubs.
  await expect(page).toHaveURL(/\/app\/onboarding\/nano-download\?fakeChecks=slowDownloadsHeld$/);
  await expect(page.locator("#nano-title")).toBeFocused();

  await page.getByRole("button", { name: "Download" }).click();
  await releaseFakeDownload(page);
  await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page).toHaveURL(/\/app\/onboarding\/voice-download\?fakeChecks=slowDownloadsHeld$/);
  await expect(page.locator("#voice-title")).toBeFocused();

  await page.getByRole("button", { name: "Download" }).click();
  await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page).toHaveURL(/\/app\/onboarding\/speech\?fakeChecks=slowDownloadsHeld$/);
  await expect(page.locator("#speech-title")).toBeFocused();

  await page.getByRole("button", { name: "Install" }).click();
  await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup\?fakeChecks=slowDownloadsHeld$/);
  await expect(page.locator("#buddy-title")).toBeFocused();

  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/app\/dashboard\?fakeChecks=slowDownloadsHeld$/);
  await expect(page.locator("#dash-title")).toBeFocused();
});

test("@onboarding the Prompt API step focuses its heading", async ({ page }) => {
  await page.goto("/app?fakeChecks=no-prompt-api");

  await expect(page).toHaveURL(/\/app\/onboarding\/prompt-api\?fakeChecks=no-prompt-api$/);
  await expect(page.locator("#prompt-api-title")).toBeFocused();
});

test("@onboarding the cannot-run step focuses its heading", async ({ page }) => {
  await page.goto("/app?fakeChecks=cannot-run");

  await expect(page).toHaveURL(/\/app\/onboarding\/prompt-api\?fakeChecks=cannot-run$/);
  await expect(page.locator("#cannot-run-title")).toBeFocused();
});

test("@onboarding a skipped speech step stays away after a reload", async ({ page }) => {
  await page.goto("/app?fakeChecks=speech-install-fails");
  await page.getByRole("button", { name: "Continue as guest" }).click();

  await expect(page).toHaveURL(/\/app\/onboarding\/speech\?fakeChecks=speech-install-fails$/);
  await expect(page.locator("#speech-title")).toBeFocused();
  // Skip appears once Chrome refused the install (owner's round 6 decision).
  await page.getByRole("button", { name: "Install" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.getByRole("button", { name: "Skip" }).click();

  await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup\?fakeChecks=speech-install-fails$/);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/app\/dashboard\?fakeChecks=speech-install-fails$/);

  // The fakes start over on every load, but the user's Skip is this device's
  // choice (PRD 9.1 step 4), so the step must not ask again.
  await page.reload();
  await expect(page).toHaveURL(/\/app\/dashboard\?fakeChecks=speech-install-fails$/);
  await expect(page.getByRole("heading", { name: "What are we getting done?" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Set up voice input" })).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("dakoro.voice-input"))).toBe("off");
  expect(await page.evaluate(() => localStorage.getItem("dakoro.voice-input-choice"))).toBe("off");
});

test("@onboarding a browser without the Prompt API gets the switches", async ({ page }) => {
  await page.goto("/app?fakeChecks=no-prompt-api");

  await expect(page.getByRole("heading", { name: "Switch on Chrome's AI" })).toBeVisible();
  await expect(page.getByText(/Chrome 148 or newer/)).toBeVisible();
  await expect(page.getByText(/On a computer/)).toBeVisible();
  await expect(page.getByText("Relaunch Chrome after updating")).toBeVisible();
  // The old flag rows required turning on flags Chrome no longer gates the API behind.
  await expect(page.getByText(/chrome:\/\/flags/)).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Get the latest Chrome (opens in a new tab)" }),
  ).toHaveAttribute("href", "https://www.google.com/chrome/");

  await page.getByRole("button", { name: "Check again" }).click();
  await expect(page.getByRole("heading", { name: "Switch on Chrome's AI" })).toBeVisible();
});

test("@onboarding a device that can't run Nano gets the requirements, not a guess", async ({
  page,
}) => {
  await page.goto("/app?fakeChecks=cannot-run");

  await expect(page.getByRole("heading", { name: "Gemini Nano can't run here" })).toBeVisible();
  await expect(page.getByText("Chrome didn't say why. It needs all three.")).toBeVisible();
  await expect(page.getByText("22 GB free storage")).toBeVisible();
  await expect(page.getByText("4 GB+ graphics memory, or 16 GB RAM and 4 CPU cores")).toBeVisible();
  await expect(
    page.getByText("Windows 10 or 11, macOS 13+, Linux or Chromebook Plus"),
  ).toBeVisible();
  await expect(page.getByText("chrome://on-device-internals")).toBeVisible();
  // A supported desktop platform cannot be marked from free disk, RAM or GPU.
  await expect(page.getByText("Missing")).toHaveCount(0);
});

/** Guest → Buddy setup, where the avatar and name are chosen. */
async function openBuddySetup(page: Page) {
  await page.goto("/app?fakeChecks=all-ok");
  await page.getByRole("button", { name: "Continue as guest" }).click();
  await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup/);
  await expect(page.locator("#buddy-title")).toBeVisible();
}

function expectSameBoxesAgain(
  before: Record<string, { x: number; y: number; width: number; height: number }>,
  after: Record<string, { x: number; y: number; width: number; height: number }>,
  phase: string,
) {
  for (const part of Object.keys(before)) {
    const first = before[part];
    const next = after[part];
    if (!first || !next) throw new Error(`Missing ${part} boxes during ${phase}.`);
    for (const edge of ["x", "y", "width", "height"] as const) {
      expect(
        Math.abs(first[edge] - next[edge]),
        `${part}.${edge} moved during ${phase}`,
      ).toBeLessThanOrEqual(0.5);
    }
  }
}

const BUDDY_PARTS = {
  face: ".buddy-step__face",
  name: ".buddy-step__name",
  styles: ".buddy-pick__rail",
  grid: ".buddy-pick__grid",
  actions: ".buddy-step__actions",
} as const;

async function buddyBoxes(page: Page) {
  return page.evaluate((selectors: Record<string, string>) => {
    const boxes: Record<string, { x: number; y: number; width: number; height: number }> = {};
    for (const [name, selector] of Object.entries(selectors)) {
      const element = document.querySelector(selector);
      if (!element) throw new Error(`Buddy setup is missing ${selector}.`);
      const rect = element.getBoundingClientRect();
      boxes[name] = { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    }
    return boxes;
  }, BUDDY_PARTS);
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const) {
  test(`@onboarding Buddy setup keeps every part still at ${viewport.width}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openBuddySetup(page);
    const before = await buddyBoxes(page);

    // A style chosen by its face, then a character from the loaded grid.
    await page.getByRole("radio", { name: "Robots" }).click();
    await page.getByRole("option", { name: "Character 3", exact: true }).click();
    expectSameBoxesAgain(before, await buddyBoxes(page), "style and character");

    // Back to Eri: the first cell of every style.
    await page.getByRole("option", { name: "Eri" }).click();
    expectSameBoxesAgain(before, await buddyBoxes(page), "Eri");

    // Typing the name moves nothing either.
    await page.getByRole("textbox", { name: "Buddy calls you" }).fill("Ada");
    expectSameBoxesAgain(before, await buddyBoxes(page), "name");
  });
}

test("@onboarding a DiceBear choice is saved and drawn after a reload", async ({ page }) => {
  await openBuddySetup(page);
  await page.getByRole("option", { name: "Character 3", exact: true }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/app\/dashboard/);
  await expect(page.locator(".dash-hero .buddy-avatar")).toHaveAttribute("data-kind", "dicebear");

  await page.reload();
  await expect(page.locator("#dash-title")).toBeVisible();
  await expect(page.locator(".dash-hero .buddy-avatar")).toHaveAttribute("data-kind", "dicebear");
});

test("@onboarding Eri stays the default, and picking Eri back saves it", async ({ page }) => {
  await openBuddySetup(page);
  // The setup starts on Eri.
  await expect(page.locator(".buddy-step__face")).toHaveAttribute("data-kind", "eri");
  await page.getByRole("option", { name: "Character 2", exact: true }).click();
  await expect(page.locator(".buddy-step__face")).toHaveAttribute("data-kind", "dicebear");
  await page.getByRole("option", { name: "Eri" }).click();
  await expect(page.locator(".buddy-step__face")).toHaveAttribute("data-kind", "eri");

  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/app\/dashboard/);
  await expect(page.locator(".dash-hero .buddy-avatar")).toHaveAttribute("data-kind", "eri");
});
