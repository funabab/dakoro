import { expect, type Page, test } from "@playwright/test";
import { listAuthUids, readUserRecord, writeBuddyProfile } from "./emulators";

/**
 * The paths the app has put in the URL, including history API replacements.
 * A gate redirect uses `replaceState`, which fires no navigation event.
 */
async function recordAppPaths(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const paths: string[] = [];
    (window as unknown as { __appPaths?: string[] }).__appPaths = paths;
    const record = () => paths.push(`${window.location.pathname}${window.location.search}`);
    const push = history.pushState.bind(history);
    const replace = history.replaceState.bind(history);
    history.pushState = (data, unused, url) => {
      push(data, unused, url);
      record();
    };
    history.replaceState = (data, unused, url) => {
      replace(data, unused, url);
      record();
    };
    record();
  });
}

async function appPaths(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __appPaths?: string[] }).__appPaths ?? []);
}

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
    const accountsBefore = await listAuthUids();

    await expect(page).toHaveURL(/\/app\/sign-in\?fakeChecks=all-ok$/);
    await page.getByRole("button", { name: "Continue as guest" }).click();

    // A new account has no Buddy fields, so Buddy setup comes before the
    // dashboard even when the device reports nothing missing.
    await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup\?fakeChecks=all-ok$/);
    await expect(page.locator("#buddy-setup-title")).toBeFocused();
    // The heading receives focus so the screen is announced, but it is not a
    // control: a mouse path must not paint a focus ring around it.
    expect(
      await page.locator("#buddy-setup-title").evaluate((el) => getComputedStyle(el).outlineStyle),
    ).toBe("none");
    await page.getByRole("button", { name: "Continue" }).click();

    await expect(page).toHaveURL(/\/app\/dashboard\?fakeChecks=all-ok$/);
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    await expect(page.locator("#dashboard-title")).toBeFocused();
    await expect(page.getByText("Guest")).toBeVisible();

    // The guest sign-in wrote users/{uid} in the emulator, not just in memory.
    const created = (await listAuthUids()).filter((uid) => !accountsBefore.includes(uid));
    expect(created).toHaveLength(1);
    const uid = created[0];
    if (!uid) throw new Error("The guest click did not create an account.");
    await expect
      .poll(async () => (await readUserRecord(uid)) !== null, {
        message: "users/{uid} should exist after the first sign-in",
      })
      .toBe(true);

    const record = await readUserRecord(uid);
    expect(record?.fields?.timeZone?.stringValue).toBeTruthy();
    expect(record?.fields?.createdAt?.timestampValue).toBeTruthy();
  });

  test("a returning account reloads on the dashboard without a detour", async ({ page }) => {
    await recordAppPaths(page);
    await page.goto("/app?fakeChecks=all-ok");
    const accountsBefore = await listAuthUids();

    await page.getByRole("button", { name: "Continue as guest" }).click();
    await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup/);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL(/\/app\/dashboard/);

    const created = (await listAuthUids()).filter((uid) => !accountsBefore.includes(uid));
    const uid = created[0];
    if (!uid) throw new Error("The guest click did not create an account.");
    await expect.poll(async () => (await readUserRecord(uid)) !== null).toBe(true);
    await writeBuddyProfile(uid);

    // The account now has a Buddy profile, so this tab is a returning account.
    await page.reload();
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    await expect(page).toHaveURL(/\/app\/dashboard/);

    // The checks finish before auth restores, but the gate must not act on
    // them until this uid's own read is done: no Buddy setup detour.
    const paths = await appPaths(page);
    expect(paths.filter((path) => path.startsWith("/app/onboarding"))).toEqual([]);
  });

  test("a missing onboarding step comes before the dashboard", async ({ page }) => {
    await page.goto("/app?fakeChecks=needs-nano");

    await expect(page).toHaveURL(/\/app\/sign-in\?fakeChecks=needs-nano$/);
    await page.getByRole("button", { name: "Continue as guest" }).click();

    await expect(page).toHaveURL(/\/app\/onboarding\/nano-download\?fakeChecks=needs-nano$/);
    await expect(page.getByRole("heading", { name: "Download the on-device model" })).toBeVisible();

    // The fake download needs the same click the real one does.
    await page.getByRole("button", { name: "Download" }).click();
    await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();
    await page.getByRole("button", { name: "Continue" }).click();

    await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup\?fakeChecks=needs-nano$/);
    await page.getByRole("button", { name: "Continue" }).click();

    await expect(page).toHaveURL(/\/app\/dashboard\?fakeChecks=needs-nano$/);
  });

  test("gate redirects replace history so Back leaves the app", async ({ page }) => {
    await page.goto("/");
    await page.goto("/app/dashboard");
    await expect(page).toHaveURL(/\/app\/sign-in$/);

    // Sign-in, Buddy setup and the dashboard are all replacements, not pushes.
    await page.getByRole("button", { name: "Continue as guest" }).click();
    await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup$/);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL(/\/app\/dashboard$/);

    // The brand goes to the dashboard itself, so it adds no second entry for
    // Back to land on.
    const historyLength = await page.evaluate(() => history.length);
    await page.getByRole("link", { name: "Dakoro home" }).click();
    await expect(page).toHaveURL(/\/app\/dashboard$/);
    expect(await page.evaluate(() => history.length)).toBe(historyLength);

    await page.goBack();
    await expect(page).toHaveURL((url) => url.pathname === "/");
    await expect(page.getByRole("heading", { name: "Your quiet work buddy." })).toBeVisible();
  });
});
