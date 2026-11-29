import { expect, test } from "@playwright/test";

/**
 * The auth shell against the local Auth and Firestore emulators.
 * `pnpm test:e2e` starts both; `?fakeChecks=` gives the gate a device state
 * without needing Gemini Nano.
 */
test.describe("@auth", () => {
  test("a signed-out visit to an app URL lands on sign-in", async ({ page }) => {
    await page.goto("/app/dashboard");

    await expect(page).toHaveURL(/\/app\/sign-in$/);
    await expect(page.getByRole("heading", { name: "Welcome to Dakoro" })).toBeVisible();
    // The gate redirect puts focus on the new screen's heading.
    await expect(page.locator("#sign-in-title")).toBeFocused();
    await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue as guest" })).toBeVisible();
  });

  test("an explicit guest reaches the dashboard with fake checks", async ({ page }) => {
    await page.goto("/app?fakeChecks=all-ok");

    await expect(page).toHaveURL(/\/app\/sign-in$/);
    await page.getByRole("button", { name: "Continue as guest" }).click();

    // A new account has no Buddy fields, so Buddy setup comes before the
    // dashboard even when the device reports nothing missing.
    await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup$/);
    await expect(page.locator("#buddy-setup-title")).toBeFocused();
    await page.getByRole("button", { name: "Continue" }).click();

    await expect(page).toHaveURL(/\/app\/dashboard$/);
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    await expect(page.locator("#dashboard-title")).toBeFocused();
    await expect(page.getByText("Guest")).toBeVisible();
  });

  test("a missing onboarding step comes before the dashboard", async ({ page }) => {
    await page.goto("/app?fakeChecks=needs-nano");

    await expect(page).toHaveURL(/\/app\/sign-in$/);
    await page.getByRole("button", { name: "Continue as guest" }).click();

    await expect(page).toHaveURL(/\/app\/onboarding\/nano-download$/);
    await expect(page.getByRole("heading", { name: "Download the on-device model" })).toBeVisible();

    await page.getByRole("button", { name: "Continue" }).click();

    await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup$/);
    await page.getByRole("button", { name: "Continue" }).click();

    await expect(page).toHaveURL(/\/app\/dashboard$/);
  });
});
