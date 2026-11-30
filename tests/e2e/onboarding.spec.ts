import { expect, signedInUid, test } from "./support/app";
import { readRecord } from "./support/firestore";

/**
 * Onboarding (PRD 9.1): the Prompt API check first and silently, then
 * sign-in, then only the steps this browser or this account is missing.
 * What the browser "has" is set per test through the stand-in Prompt API,
 * speech pack and voice-model cache.
 */
// No browser is blocked for lacking Gemini Nano (owner, 2026-11-30): it gets
// the cloud reader, whichever browser it is. That journey is in
// cloud-reader.spec.ts.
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
