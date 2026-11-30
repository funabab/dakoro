import { expect, signedInUid, test } from "./support/app";
import { readRecord } from "./support/firestore";

/**
 * Onboarding (PRD 9.1): the Prompt API check first and silently, then
 * sign-in, then only the steps this browser or this account is missing.
 * What the browser "has" is set per test through the stand-in Prompt API,
 * speech pack and voice-model cache.
 */
// A browser without Gemini Nano is only blocked when it is not a desktop
// Chromium browser (PRD 9.1); desktop Chrome without Nano is in
// cloud-reader.spec.ts.
test.describe("@onboarding a browser that can't run Dakoro", () => {
  test.use({ device: { nano: "none", desktopChrome: false } });

  test("without the Prompt API there are instructions and no way further", async ({ page }) => {
    await page.goto("/app");
    // Before sign-in: nobody signs in to a browser that can't run Dakoro.
    await expect(page).toHaveURL(/\/app\/onboarding\/prompt-api$/);
    await expect(page.getByRole("heading", { name: "Switch on Chrome's AI" })).toBeFocused();
    await expect(page.getByText(/Chrome 148 or newer/)).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Get the latest Chrome (opens in a new tab)" }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Check again" }).click();
    await expect(page.getByRole("heading", { name: "Switch on Chrome's AI" })).toBeVisible();
    await page.goto("/app/dashboard");
    await expect(page).toHaveURL(/\/app\/onboarding\/prompt-api$/);
  });
});

test.describe("@onboarding a device that can't run Gemini Nano", () => {
  test.use({ device: { nano: "unavailable", desktopChrome: false } });

  test("says so, lists what Nano needs, and goes no further", async ({ page }) => {
    await page.goto("/app");
    await expect(page.getByRole("heading", { name: "Gemini Nano can't run here" })).toBeFocused();
    await expect(page.getByText("22 GB free storage")).toBeVisible();
    await expect(page.getByText("chrome://on-device-internals")).toBeVisible();
    await page.goto("/app/dashboard");
    await expect(page.getByRole("heading", { name: "Gemini Nano can't run here" })).toBeVisible();
  });
});

test.describe("@onboarding the first run of a new browser", () => {
  test.use({ device: { nano: "downloadable", speech: "missing" } });

  test("downloads Gemini Nano with its progress, installs the speech pack, sets Buddy up", async ({
    page,
  }) => {
    await page.goto("/app");
    await page.getByRole("button", { name: "Continue as guest" }).click();

    await expect(page).toHaveURL(/\/app\/onboarding\/nano-download$/);
    await expect(page.getByRole("heading", { name: "Gemini Nano" })).toBeFocused();
    const bar = page.getByRole("progressbar", { name: "Gemini Nano download" });
    await page.getByRole("button", { name: "Download" }).click();
    // Chrome reports the download; the bar follows it to the end.
    await expect(bar).toHaveAttribute("aria-valuenow", /^[1-9]/);
    await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();
    await page.getByRole("button", { name: "Continue" }).click();

    // The voice is already in this browser's cache, so that step is skipped.
    await expect(page).toHaveURL(/\/app\/onboarding\/speech$/);
    await expect(page.getByRole("heading", { name: "Your voice" })).toBeFocused();
    await page.getByRole("button", { name: "Install" }).click();
    await expect(page.getByText("All set. Voice input is on.")).toBeVisible();
    await page.getByRole("button", { name: "Continue" }).click();

    await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup$/);
    await page.getByRole("textbox", { name: "Buddy calls you" }).fill("Tola");
    await page.getByRole("radio", { name: "Robots" }).click();
    await page.getByRole("option", { name: "Character 3", exact: true }).click();
    const uid = await signedInUid(page);
    await page.getByRole("button", { name: "Continue" }).click();

    await expect(page).toHaveURL(/\/app\/dashboard$/);
    await expect(page.getByText("Tola", { exact: false }).first()).toBeVisible();
    await expect(page.locator(".dash-hero .buddy-avatar")).toHaveAttribute("data-kind", "dicebear");
    expect((await readRecord(`users/${uid}`))?.buddy).toMatchObject({
      userName: "Tola",
      avatar: { kind: "dicebear", style: "bottts-neutral" },
    });

    // Nothing is missing any more: the next open goes straight in, and the
    // avatar is drawn from the account, not from this page's memory.
    await page.reload();
    await expect(page.getByRole("heading", { name: "What are we getting done?" })).toBeVisible();
    await expect(page.locator(".dash-hero .buddy-avatar")).toHaveAttribute("data-kind", "dicebear");
  });
});

test.describe("@onboarding a download that stops", () => {
  test.use({ device: { nano: "downloadable", nanoDownloadFails: true } });

  test("says what happened in the same place and offers Try again", async ({ page }) => {
    await page.goto("/app");
    await page.getByRole("button", { name: "Continue as guest" }).click();
    await page.getByRole("button", { name: "Download" }).click();
    await expect(page.getByRole("alert")).toHaveText("Chrome stopped the download.");
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue" })).toHaveCount(0);
  });
});

test.describe("@onboarding a model that went missing", () => {
  test.use({ voiceModel: false });

  test("only the missing step is shown again", async ({ page }) => {
    await page.goto("/app");
    await page.getByRole("button", { name: "Continue as guest" }).click();
    // Nano and the speech pack are here; only Buddy's voice is not.
    await expect(page).toHaveURL(/\/app\/onboarding\/voice-download$/);
    await expect(page.getByRole("heading", { name: "Buddy's voice" })).toBeFocused();
    await expect(page.getByRole("button", { name: "Download" })).toBeVisible();
  });
});

test.describe("@onboarding skipping voice input", () => {
  test.use({ device: { speech: "missing", speechInstallFails: true } });

  test("a Skip is the account's choice: the step stays away and there is no mic", async ({
    page,
  }) => {
    await page.goto("/app");
    await page.getByRole("button", { name: "Continue as guest" }).click();
    await expect(page).toHaveURL(/\/app\/onboarding\/speech$/);
    await page.getByRole("button", { name: "Install" }).click();
    await expect(page.getByRole("alert")).toHaveText(
      "Chrome didn't install it. Skip turns voice input off.",
    );
    await page.getByRole("button", { name: "Skip" }).click();
    await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup$/);
    const uid = await signedInUid(page);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL(/\/app\/dashboard$/);

    // Saved to the account, so it follows the user (PRD 9.15).
    await expect
      .poll(async () => (await readRecord(`users/${uid}`))?.settings)
      .toMatchObject({ voiceInput: "off" });
    await page.reload();
    await expect(page.getByRole("heading", { name: "What are we getting done?" })).toBeVisible();
    await expect(page).toHaveURL(/\/app\/dashboard$/);
  });
});

test.describe("@onboarding a browser without on-device speech", () => {
  test.use({ device: { speech: "unsupported" } });

  test("skips the speech step and never offers a mic", async ({ page }) => {
    await page.goto("/app");
    await page.getByRole("button", { name: "Continue as guest" }).click();
    await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup$/);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("textbox", { name: "What are you trying to get done?" }).fill("Read");
    await expect(page.locator(".watch__names").first()).not.toBeEmpty();
    await page.locator(".composer").getByRole("button", { name: "Start session" }).click();
    await expect(page.getByRole("textbox", { name: "Your plan" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Say it" })).toHaveCount(0);
    await expect(page.getByText(/Type it in the message box\./)).toBeVisible();
  });
});
