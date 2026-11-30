import type { Page } from "@playwright/test";
import {
  enterAsGuest,
  expect,
  signedInUid,
  signInWithExistingGoogleAccount,
  signInWithNewGoogleAccount,
  test,
} from "./support/app";
import { listIds, readRecord, seedDailySessions, writeRecord } from "./support/firestore";

/**
 * Signing in, guests, and a guest becoming a Google account (PRD 9.2),
 * against the Auth and Firestore emulators.
 */

/**
 * The paths the app has put in the URL, including history API replacements.
 * A gate redirect uses `replaceState`, which fires no navigation event.
 */
async function recordAppPaths(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const paths: string[] = [];
    (window as unknown as { __appPaths?: string[] }).__appPaths = paths;
    const record = () => paths.push(window.location.pathname);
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

test.describe("@auth signing in", () => {
  test("a signed-out visit to any app address lands on sign-in", async ({ page }) => {
    await page.goto("/app/settings");
    await expect(page).toHaveURL(/\/app\/sign-in$/);
    await expect(page.getByRole("heading", { name: "Your seat’s ready." })).toBeFocused();
    await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue as guest" })).toBeVisible();
  });

  test("a guest sets Buddy up and reaches the dashboard, with a record of their own", async ({
    page,
  }) => {
    await page.goto("/app");
    await page.getByRole("button", { name: "Continue as guest" }).click();
    await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup$/);
    await expect(page.locator("#buddy-title")).toBeFocused();
    const uid = await signedInUid(page);
    await page.getByRole("button", { name: "Continue" }).click();

    await expect(page).toHaveURL(/\/app\/dashboard$/);
    await expect(page.getByRole("heading", { name: "What are we getting done?" })).toBeFocused();
    await expect(page.getByText("good", { exact: false }).first()).toContainText("Friend");
    // A guest has the standing card and no way to sign out (PRD 9.2).
    await expect(page.getByText("Sign in to keep your records")).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Sign out" })).toHaveCount(0);

    const record = await readRecord(`users/${uid}`);
    // The zone is recorded at the first sign-in, as a named zone.
    expect(record?.timeZone).toBe("Africa/Lagos");
    expect(record?.createdAt).toEqual(expect.any(Number));
    expect(record?.buddy).toEqual({ userName: "Friend", avatar: { kind: "eri" } });
  });

  test("a returning account opens straight on the dashboard", async ({ page }) => {
    await recordAppPaths(page);
    await enterAsGuest(page, { name: "Ada" });
    await page.reload();
    await expect(page.getByRole("heading", { name: "What are we getting done?" })).toBeVisible();
    await expect(page.getByText("Ada", { exact: false }).first()).toBeVisible();
    const paths = await page.evaluate(
      () => (window as unknown as { __appPaths?: string[] }).__appPaths ?? [],
    );
    // No detour through sign-in or Buddy setup on the way.
    expect(paths.filter((path) => /onboarding|sign-in/.test(path))).toEqual([]);
  });

  test("gate redirects replace history, so Back leaves the app", async ({ page }) => {
    await page.goto("/");
    await page.goto("/app/dashboard");
    await expect(page).toHaveURL(/\/app\/sign-in$/);
    await page.getByRole("button", { name: "Continue as guest" }).click();
    await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup$/);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL(/\/app\/dashboard$/);

    await page.goBack();
    await expect(page).toHaveURL((url) => url.pathname === "/");
  });

  test("a guest is reminded to sign in once per app open", async ({ page }) => {
    await enterAsGuest(page);
    const reminder = page.getByText("You're working as a guest");
    await expect(reminder).toBeVisible();

    await page.getByRole("link", { name: "Routines" }).click();
    await expect(page).toHaveURL(/\/app\/routines/);
    await page.getByRole("link", { name: "Dashboard", exact: true }).click();
    await expect(page).toHaveURL(/\/app\/dashboard/);
    await expect(reminder).toHaveCount(0);

    // A reload is a new open: there is no "don't show again".
    await page.reload();
    await expect(reminder).toBeVisible();
  });

  test("a new Google account goes through Buddy setup and can sign out", async ({ page }) => {
    await page.goto("/app");
    await signInWithNewGoogleAccount(
      page,
      page.getByRole("button", { name: "Continue with Google" }),
      "tola@example.com",
      "Tola Adeyemi",
    );
    await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup$/);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL(/\/app\/dashboard$/);
    await expect(page.locator(".side__account")).toContainText("tola@example.com");
    // A signed-in account gets no guest reminder.
    await expect(page.getByText("You're working as a guest")).toHaveCount(0);

    await page.getByRole("button", { name: "Account: Tola Adeyemi" }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/app\/sign-in$/);
    // Signed out means signed out: the app is closed again.
    await page.goto("/app/dashboard");
    await expect(page).toHaveURL(/\/app\/sign-in$/);
  });
});

test.describe("@auth a guest signing in with Google", () => {
  test("a new Google account keeps every session, the streak and the zone", async ({ page }) => {
    const uid = await enterAsGuest(page);
    await seedDailySessions(uid, 3);
    await writeRecord(`users/${uid}/awards/first-anchor`, {
      id: "first-anchor",
      tier: null,
      progress: 1,
      earnedAt: new Date(),
      seenAt: new Date(),
    });

    await signInWithNewGoogleAccount(
      page,
      page.locator(".side__guest").getByRole("button", { name: "Sign in with Google" }),
      "new-guest@example.com",
      "New Guest",
    );

    // The link keeps the uid, so the reload comes back as Google on the same
    // account, with the same records and the zone it recorded as a guest.
    await expect(page.locator(".side__account")).toContainText("new-guest@example.com");
    await expect(page).toHaveURL(/\/app\/dashboard/);
    expect(await signedInUid(page)).toBe(uid);
    expect(await listIds(`users/${uid}/sessions`)).toHaveLength(3);
    expect((await readRecord(`users/${uid}`))?.timeZone).toBe("Africa/Lagos");
    await expect(page.getByRole("button", { name: /3 day streak/ })).toBeVisible();

    // Signing in is Safe Harbour (PRD B.2): earned on this open, shown here.
    await expect(page.locator(".award-moment").getByText("Safe Harbour")).toBeVisible();
    expect(await listIds(`users/${uid}/awards`)).toContain("safe-harbour");
  });

  test("an account that already exists is opened only after a warning, and the guest's records go", async ({
    page,
  }) => {
    // The Google account this browser will find later.
    await page.goto("/app");
    await signInWithNewGoogleAccount(
      page,
      page.getByRole("button", { name: "Continue with Google" }),
      "existing@example.com",
      "Existing",
    );
    await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup$/);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL(/\/app\/dashboard$/);
    const googleUid = await signedInUid(page);
    await page.getByRole("button", { name: "Account: Existing" }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/app\/sign-in$/);

    // The same browser becomes a guest with records of its own.
    await page.getByRole("button", { name: "Continue as guest" }).click();
    await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup$/);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL(/\/app\/dashboard$/);
    const guestUid = await signedInUid(page);
    expect(guestUid).not.toBe(googleUid);
    await seedDailySessions(guestUid, 3);

    await signInWithExistingGoogleAccount(
      page,
      page.locator(".side__guest").getByRole("button", { name: "Sign in with Google" }),
      "existing@example.com",
    );

    // The warning comes before anything changes.
    const warning = page.getByRole("alertdialog");
    await expect(warning).toContainText("This Google account already has Dakoro data");
    await expect(warning).toContainText("existing@example.com");
    expect(await listIds(`users/${guestUid}/sessions`)).toHaveLength(3);

    await page.getByRole("button", { name: "Sign in and delete guest data" }).click();
    await expect(page.locator(".side__account")).toContainText("existing@example.com");
    expect(await signedInUid(page)).toBe(googleUid);
    expect(await readRecord(`users/${guestUid}`)).toBeNull();
    for (const name of ["sessions", "routines", "activity", "awards"]) {
      expect(await listIds(`users/${guestUid}/${name}`)).toEqual([]);
    }
  });
});

test.describe("@auth getting around", () => {
  test("the sidebar's links open each page, and its collapse is remembered", async ({ page }) => {
    await enterAsGuest(page);
    for (const [link, heading] of [
      ["Routines", "Routines"],
      ["Activity", "Activity"],
      ["Achievements", "Achievements"],
      ["Settings", "Settings"],
    ] as const) {
      await page.getByRole("link", { name: link, exact: true }).click();
      await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible();
    }

    await page.getByRole("button", { name: "Collapse sidebar" }).click();
    await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
  });

  test("on a phone the menu opens a drawer that goes to the chosen page", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await enterAsGuest(page);
    await page.getByRole("button", { name: "Menu" }).click();
    await page
      .getByRole("dialog", { name: "Menu" })
      .getByRole("link", { name: "Routines" })
      .click();
    await expect(page).toHaveURL(/\/app\/routines/);
    await expect(page.getByRole("heading", { name: "Routines", level: 1 })).toBeFocused();
  });
});
