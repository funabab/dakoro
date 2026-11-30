import type { Page } from "@playwright/test";
import {
  enterAsGuest,
  expect,
  shownNotifications,
  signedInUid,
  signInWithNewGoogleAccount,
  skipToWatching,
  startSession,
  test,
} from "./support/app";
import { listIds, readRecord, seedDailySessions } from "./support/firestore";

/**
 * Settings (PRD 9.15): every change is saved to the account, applies to the
 * app and to the next session, and is still there after a reload.
 */

async function openSettings(page: Page, section?: string) {
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  if (section) {
    await page
      .getByRole("navigation", { name: "Settings" })
      .getByRole("button", { name: section })
      .click();
  }
}

/**
 * Flips an on/off setting the way a person does: by pressing the switch
 * itself. Its `<input>` is visually hidden, so a click aimed at the input
 * lands on the control drawn over it.
 */
async function flip(page: Page, name: string) {
  await page.locator(".switch", { has: page.getByRole("switch", { name }) }).click();
}

async function settingsOf(uid: string) {
  return ((await readRecord(`users/${uid}`))?.settings ?? {}) as Record<string, unknown>;
}

test.describe("@settings appearance", () => {
  test.use({ colorScheme: "light" });

  test("the theme and Reduce motion apply at once, are saved, and survive a reload", async ({
    page,
  }) => {
    const uid = await enterAsGuest(page);
    await openSettings(page);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

    await page.getByRole("radio", { name: "Dark" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.getByText("Saved")).toBeVisible();

    await page
      .getByRole("radiogroup", { name: "Reduce motion" })
      .getByRole("radio", { name: "Always" })
      .click();
    await expect(page.locator("html")).toHaveAttribute("data-motion", "reduce");

    await expect
      .poll(() => settingsOf(uid))
      .toMatchObject({ theme: "dark", reduceMotion: "always" });

    // After a reload the first paint is already dark, and the account agrees.
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator("html")).toHaveAttribute("data-motion", "reduce");
    await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();
  });
});

test.describe("@settings you and Buddy", () => {
  test("a new name and avatar show on the dashboard and are saved to the account", async ({
    page,
  }) => {
    const uid = await enterAsGuest(page);
    await openSettings(page, "You and Buddy");

    const name = page.getByRole("textbox", { name: "Your name" });
    await name.fill("Tola");
    await name.blur();
    await expect(page.getByText("Saved")).toBeVisible();

    await page
      .locator(".set-row", { hasText: "Buddy's avatar" })
      .getByRole("button", { name: "Change" })
      .click();
    const picker = page.getByRole("dialog", { name: "Buddy's avatar" });
    await picker.getByRole("radio", { name: "Robots" }).click();
    await picker.getByRole("option", { name: "Character 2", exact: true }).click();
    await picker.getByRole("button", { name: "Use this avatar" }).click();

    await expect
      .poll(async () => (await readRecord(`users/${uid}`))?.buddy)
      .toMatchObject({ userName: "Tola", avatar: { kind: "dicebear", style: "bottts-neutral" } });

    await page.getByRole("link", { name: "Dashboard", exact: true }).click();
    await expect(page.getByText("Tola", { exact: false }).first()).toBeVisible();
    await expect(page.locator(".dash-hero .buddy-avatar")).toHaveAttribute("data-kind", "dicebear");
    // A name and avatar of one's own is Meet Buddy (PRD B.2).
    await expect(page.locator(".award-moment")).toContainText("Meet Buddy");
  });
});

test.describe("@settings two tabs", () => {
  test.use({ colorScheme: "light" });

  test("a new avatar and theme chosen in one tab show in the other without a reload", async ({
    page,
    context,
  }) => {
    await enterAsGuest(page);
    // A second tab of the same account, left on the dashboard.
    const other = await context.newPage();
    await other.goto("/app/dashboard");
    await expect(other.locator(".dash-hero .buddy-avatar")).toHaveAttribute("data-kind", "eri");

    await openSettings(page, "You and Buddy");
    await page
      .locator(".set-row", { hasText: "Buddy's avatar" })
      .getByRole("button", { name: "Change" })
      .click();
    const picker = page.getByRole("dialog", { name: "Buddy's avatar" });
    await picker.getByRole("radio", { name: "Robots" }).click();
    await picker.getByRole("option", { name: "Character 2", exact: true }).click();
    await picker.getByRole("button", { name: "Use this avatar" }).click();
    await expect(page.getByText("Saved")).toBeVisible();

    await expect(other.locator(".dash-hero .buddy-avatar")).toHaveAttribute(
      "data-kind",
      "dicebear",
    );

    // Settings follow the same way.
    await openSettings(page, "Appearance");
    await page.getByRole("radio", { name: "Dark" }).click();
    await expect(other.locator("html")).toHaveAttribute("data-theme", "dark");
  });
});

test.describe("@settings session defaults", () => {
  test("the defaults fill setup, and the music default plays in the next session", async ({
    page,
  }) => {
    const uid = await enterAsGuest(page);
    await openSettings(page, "Session defaults");

    await page
      .getByRole("radiogroup", { name: "Default mode" })
      .getByRole("radio", { name: "Focused" })
      .click();
    const minutes = page.getByRole("textbox", { name: "Minutes" }).first();
    await minutes.click();
    await minutes.press("ControlOrMeta+a");
    await minutes.pressSequentially("45");
    await minutes.press("Tab");
    await flip(page, "Calming music");
    await page
      .getByRole("radiogroup", { name: "Music track" })
      .getByRole("radio", { name: "Guitar" })
      .click();

    await expect
      .poll(() => settingsOf(uid))
      .toMatchObject({
        defaultMode: "focused",
        defaultMinutes: 45,
        music: true,
        musicTrack: "guitar",
      });

    // Both forms of setup start from the account's defaults.
    await page.getByRole("link", { name: "Dashboard", exact: true }).click();
    await expect(page.getByRole("button", { name: "How long: 45 minutes" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Mode: Focused" })).toBeVisible();
    await page.getByRole("button", { name: "Start session" }).first().click();
    const modal = page.getByRole("dialog", { name: "Start a session" });
    await expect(modal.getByRole("textbox", { name: "Minutes" })).toHaveValue(/^45/);
    await page.keyboard.press("Escape");

    // And the session starts with the music already on, on the chosen track.
    const tracks: string[] = [];
    page.on("request", (request) => {
      if (/\.webm/.test(request.url())) tracks.push(request.url());
    });
    await startSession(page, { goal: "Practise scales" });
    await expect(page.getByText("45 min")).toBeVisible();
    await skipToWatching(page);
    await expect(page.getByRole("button", { name: "Calming music", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect.poll(() => tracks.some((url) => /guitar/.test(url))).toBe(true);
  });
});

test.describe("@settings notifications", () => {
  test.use({ device: { notifications: "default", notificationAnswer: "granted" } });

  test("turns notifications on and sends a test, silent when the sound is off", async ({
    page,
  }) => {
    await enterAsGuest(page);
    await openSettings(page, "Notifications");
    // The dashboard's first visit asked already and got Allow.
    await expect(page.getByText("Buddy can reach you outside this tab")).toBeVisible();

    await flip(page, "Notification sound");
    await page.getByRole("button", { name: "Send a test notification" }).click();
    await expect(page.getByRole("button", { name: "Send a test notification" })).toHaveText("Sent");
    await expect
      .poll(async () => (await shownNotifications(page)).at(-1))
      .toMatchObject({ title: "Dakoro", tag: "dakoro-test", silent: true });
  });
});

test.describe("@settings notifications blocked", () => {
  test.use({ device: { notifications: "denied" } });

  test("says they are blocked and how to allow them, and never offers a test", async ({ page }) => {
    await enterAsGuest(page);
    await expect(page.getByText("Buddy can't reach you outside this tab")).toBeVisible();
    await openSettings(page, "Notifications");
    await expect(page.getByText("Blocked", { exact: true })).toBeVisible();
    await expect(page.getByText("Allow them for this site in Chrome's address bar")).toBeVisible();
    await expect(page.getByRole("button", { name: "Send a test notification" })).toBeDisabled();
  });
});

test.describe("@settings time zone", () => {
  test("a change applies from tomorrow and locks the next one for the interval", async ({
    page,
  }) => {
    // The app holds a change back for the last 16 minutes before the old
    // zone's midnight (the rules need the zone to keep applying for at least
    // 15 more). Lagos is UTC+1 all year, so its midnight is 23:00 UTC; unit
    // and rules tests cover that edge, and this journey sits it out.
    const toLagosMidnight = 86_400_000 - ((Date.now() + 3_600_000) % 86_400_000);
    test.skip(toLagosMidnight < 20 * 60_000, "Too close to midnight in Lagos to change the zone.");

    const uid = await enterAsGuest(page);
    await openSettings(page, "Time zone");
    await expect(page.getByText("Lagos · GMT+1")).toBeVisible();

    await page.getByRole("button", { name: "Change", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Time zone" });
    await expect(
      dialog.getByText(/Applies from tomorrow\. The next change is after/),
    ).toBeVisible();
    await dialog.getByRole("combobox", { name: "Time zone" }).fill("Tokyo");
    await page.getByRole("option", { name: /Tokyo/ }).click();
    await dialog.getByRole("button", { name: "Change time zone" }).click();

    // The new zone is recorded; today still counts in the old one.
    await expect(page.getByText("Tokyo · GMT+9")).toBeVisible();
    await expect(
      page.getByText("Applies from tomorrow. Today still counts in Lagos · GMT+1."),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Change", exact: true })).toBeDisabled();

    const record = await readRecord(`users/${uid}`);
    expect(record).toMatchObject({
      timeZone: "Asia/Tokyo",
      zoneHistory: [{ zone: "Africa/Lagos", until: expect.any(Number) }],
    });
    expect(record?.timeZoneChangedAt).toEqual(expect.any(Number));

    // After a reload it says when the next change is allowed.
    await page.reload();
    await page
      .getByRole("navigation", { name: "Settings" })
      .getByRole("button", { name: "Time zone" })
      .click();
    await expect(page.getByRole("button", { name: "Change", exact: true })).toBeDisabled();
  });
});

test.describe("@settings models and storage", () => {
  test("shows each model's status and saves when they load and unload", async ({ page }) => {
    const uid = await enterAsGuest(page);
    await openSettings(page, "Models and storage");

    for (const model of ["Gemini Nano", "Phonon", "Chrome's speech pack"]) {
      const row = page.locator(".set-row", { hasText: model });
      await expect(row).toContainText("On this computer");
      // A model that is here has no button, and nothing is ever removed.
      await expect(row.getByRole("button")).toHaveCount(0);
    }

    await page.getByRole("radio", { name: "When a session starts" }).click();
    await page.getByRole("radio", { name: "When unused for" }).click();
    await expect
      .poll(() => settingsOf(uid))
      .toMatchObject({
        modelLoading: "on-start",
        modelUnloading: "after-unused",
      });

    // With "When a session starts" nothing is loaded on the next open, and
    // the sidebar says so instead of pretending.
    await page.reload();
    await expect(page.getByText("Buddy is resting")).toBeVisible();
    await page.getByRole("button", { name: "Start session" }).first().click();
    await expect(page.getByText("Buddy is ready")).toBeVisible();
  });
});

test.describe("@settings a model that is missing", () => {
  test.use({ device: { speech: "missing", speechInstallFails: true } });

  test("can be downloaded from Settings, and that turns voice input back on", async ({ page }) => {
    await page.goto("/app");
    await page.getByRole("button", { name: "Continue as guest" }).click();
    // The install fails during onboarding, and the user skips voice input.
    await page.getByRole("button", { name: "Install" }).click();
    await page.getByRole("button", { name: "Skip" }).click();
    const uid = await signedInUid(page);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL(/\/app\/dashboard/);
    await expect.poll(() => settingsOf(uid)).toMatchObject({ voiceInput: "off" });

    await openSettings(page, "Models and storage");
    const row = page.locator(".set-row", { hasText: "Chrome's speech pack" });
    await expect(row).toContainText("Not downloaded");

    // Later, Chrome can install it.
    await page.evaluate(() => window.__dakoroTest?.setSpeechInstallFails(false));
    await row.getByRole("button", { name: "Download Chrome's speech pack" }).click();
    await expect(row).toContainText("On this computer");
    await expect(row.getByRole("button")).toHaveCount(0);
    await expect.poll(() => settingsOf(uid)).toMatchObject({ voiceInput: "on" });
  });
});

test.describe("@settings account and data", () => {
  test("a guest deletes their data and lands on sign-in with nothing left behind", async ({
    page,
  }) => {
    const uid = await enterAsGuest(page);
    await seedDailySessions(uid, 2);
    await openSettings(page, "Account and data");

    // A guest has no sign-out (PRD 9.2).
    await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(0);
    await expect(page.getByText("What leaves your device")).toBeVisible();
    await expect(page.getByText("Sent to the judge, never stored")).toBeVisible();

    await page.getByRole("button", { name: "Delete", exact: true }).click();
    const confirm = page.getByRole("alertdialog");
    await expect(confirm).toContainText("Delete your data?");
    await confirm.getByRole("button", { name: "Delete my data" }).click();

    await expect(page).toHaveURL(/\/app\/sign-in$/);
    expect(await readRecord(`users/${uid}`)).toBeNull();
    for (const name of ["sessions", "routines", "activity", "awards"]) {
      expect(await listIds(`users/${uid}/${name}`)).toEqual([]);
    }
  });

  test("a Google account deletes its account and data", async ({ page }) => {
    await page.goto("/app");
    await signInWithNewGoogleAccount(
      page,
      page.getByRole("button", { name: "Continue with Google" }),
      "leaving@example.com",
      "Leaving Soon",
    );
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL(/\/app\/dashboard$/);
    const uid = await signedInUid(page);
    await seedDailySessions(uid, 2);

    await openSettings(page, "Account and data");
    await expect(page.getByText("leaving@example.com").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete account and data" })
      .click();

    await expect(page).toHaveURL(/\/app\/sign-in$/);
    expect(await readRecord(`users/${uid}`)).toBeNull();
    expect(await listIds(`users/${uid}/sessions`)).toEqual([]);
    // The app is closed again; the address alone does not get back in. The
    // sign-in screen is on the page first, so this visit is not cut short by
    // the app still arriving there, and the gate's own redirect is the only
    // thing that can move it.
    await expect(page.getByRole("button", { name: "Continue as guest" })).toBeVisible();
    await page.goto("/app/dashboard", { waitUntil: "commit" });
    await expect(page).toHaveURL(/\/app\/sign-in$/);
    await expect(page.getByRole("button", { name: "Continue as guest" })).toBeVisible();
  });

  test("links to the credits", async ({ page }) => {
    await enterAsGuest(page);
    await openSettings(page, "Account and data");
    await page.getByRole("link", { name: "See credits" }).click();
    await expect(page).toHaveURL(/\/credits$/);
    await expect(page.getByRole("heading", { name: "Credits", level: 1 })).toBeVisible();
  });
});
