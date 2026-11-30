import { expect, type Locator, type Page, test } from "@playwright/test";
import {
  listDocuments,
  readDocument,
  readUserRecord,
  writeBuddyProfile,
  writeDocument,
} from "./emulators";

/**
 * The signed-in uid, read from this page's own Firebase Auth IndexedDB entry.
 * Diffing the Auth emulator's global account list (the old way) breaks as soon
 * as two specs run at once: each would see the other's new account.
 */
async function signedInUid(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const readUid = async (): Promise<string | null> => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("firebaseLocalStorageDb");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        if (!db.objectStoreNames.contains("firebaseLocalStorage")) return null;
        const store = db
          .transaction("firebaseLocalStorage", "readonly")
          .objectStore("firebaseLocalStorage");
        const entries = await new Promise<Array<{ fbase_key?: string; value?: unknown }>>(
          (resolve, reject) => {
            const request = store.getAll();
            request.onsuccess = () =>
              resolve(request.result as Array<{ fbase_key?: string; value?: unknown }>);
            request.onerror = () => reject(request.error);
          },
        );
        for (const entry of entries) {
          if (!entry.fbase_key?.includes(":authUser:")) continue;
          // The SDK stores the user as an object; older builds stored JSON
          // text. Accept both so an upgrade doesn't break the spec.
          const user = typeof entry.value === "string" ? JSON.parse(entry.value) : entry.value;
          if (typeof (user as { uid?: unknown } | null)?.uid === "string") {
            return (user as { uid: string }).uid;
          }
        }
        return null;
      } finally {
        db.close();
      }
    };

    // Auth persists the user just after it reports the signed-in state, and a
    // loaded machine can take a moment; poll rather than race the write.
    for (let attempt = 0; attempt < 40; attempt++) {
      const uid = await readUid();
      if (uid) return uid;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error("No signed-in user in Firebase Auth's IndexedDB.");
  });
}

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

/** Firestore REST values, so a spec can seed what the app would have written. */
const text = (value: string) => ({ stringValue: value });
const count = (value: number) => ({ integerValue: String(value) });
const truth = (value: boolean) => ({ booleanValue: value });
const stamp = (value: number | Date) => ({ timestampValue: new Date(value).toISOString() });
const none = { nullValue: null };
const values = (items: unknown[] = []) => ({ arrayValue: { values: items } });

/** Three completed days and one award, as a guest would have earned them. */
async function seedGuestRecords(uid: string): Promise<void> {
  const day = 24 * 60 * 60 * 1000;
  for (let index = 0; index < 3; index++) {
    const id = `guest-s${index + 1}`;
    const endedAt = Date.now() - (3 - index) * day;
    const startedAt = endedAt - 25 * 60 * 1000;
    await writeDocument(`users/${uid}/sessions/${id}`, {
      id: text(id),
      goal: text("Finish lesson 4"),
      keyNames: values(),
      place: text("on-screen"),
      mode: text("focused"),
      durationMinutes: count(25),
      routineOccurrenceId: none,
      planGiven: truth(false),
      status: text("finished"),
      outcome: text("completed"),
      verdict: text("done"),
      summary: text("Worked through lesson 4."),
      completionSource: text("buddy"),
      extensionsMinutes: values(),
      workedMinutes: count(25),
      offTaskNudges: count(0),
      idleNudges: count(0),
      technicalIssue: none,
      startedAt: stamp(startedAt),
      heartbeatAt: stamp(endedAt),
      endedAt: stamp(endedAt),
    });
    await writeDocument(`users/${uid}/activity/session-${id}`, {
      kind: text("session-completed"),
      at: stamp(endedAt),
      sessionId: text(id),
      outcome: text("completed"),
      place: text("on-screen"),
      mode: text("focused"),
      minutes: count(25),
      completionSource: text("buddy"),
      verdict: text("done"),
      planGiven: truth(false),
      offTaskNudges: count(0),
      idleNudges: count(0),
      extensionsCount: count(0),
      startedAt: count(startedAt),
      issue: none,
      routineId: none,
      routineOccurrenceId: none,
    });
  }
  await writeDocument(`users/${uid}/awards/first-anchor`, {
    id: text("first-anchor"),
    tier: none,
    progress: count(1),
    earnedAt: stamp(Date.now()),
    seenAt: stamp(Date.now()),
  });
}

/** The emulator widget is ready once its blocking external scripts are done. */
async function waitForWidget(popup: Page): Promise<void> {
  await popup.waitForURL(/\/emulator\/auth\/handler/);
  await popup.waitForLoadState("load");
}

/** Clicks a trigger, then adds a new Google account in the emulator's popup. */
async function addGoogleAccount(
  page: Page,
  trigger: Locator,
  email: string,
  name: string,
): Promise<void> {
  const popupPromise = page.waitForEvent("popup");
  await trigger.click();
  const popup = await popupPromise;
  await waitForWidget(popup);
  await popup.getByRole("button", { name: "Add new account" }).click();
  await popup.locator("#email-input").fill(email);
  await popup.locator("#display-name-input").fill(name);
  await popup.locator("#sign-in").click();
}

/**
 * The auth shell against the local Auth and Firestore emulators.
 * `pnpm test:e2e` starts both; `?fakeChecks=` gives the gate a device state
 * without needing Gemini Nano.
 */
test.describe("@auth", () => {
  test("a signed-out visit to an app URL lands on sign-in", async ({ page }) => {
    // The fake stands in for a browser that passes the Prompt API check;
    // Chrome under Playwright has no LanguageModel, so the real check would
    // (correctly) show the prompt step instead.
    await page.goto("/app/dashboard?fakeChecks=all-ok");

    await expect(page).toHaveURL(/\/app\/sign-in\?fakeChecks=all-ok$/);
    await expect(page.getByRole("heading", { name: "Your seat’s ready." })).toBeVisible();
    // The gate redirect puts focus on the new screen's heading.
    await expect(page.locator("#sign-in-title")).toBeFocused();
    await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue as guest" })).toBeVisible();
  });

  test("an explicit guest reaches the dashboard with fake checks", async ({ page }) => {
    await page.goto("/app?fakeChecks=all-ok");

    await expect(page).toHaveURL(/\/app\/sign-in\?fakeChecks=all-ok$/);
    await page.getByRole("button", { name: "Continue as guest" }).click();

    // A new account has no Buddy fields, so Buddy setup comes before the
    // dashboard even when the device reports nothing missing.
    await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup\?fakeChecks=all-ok$/);
    await expect(page.locator("#buddy-title")).toBeFocused();
    // The heading receives focus so the screen is announced, but it is not a
    // control: a mouse path must not paint a focus ring around it.
    expect(
      await page.locator("#buddy-title").evaluate((el) => getComputedStyle(el).outlineStyle),
    ).toBe("none");
    const uid = await signedInUid(page);
    await page.getByRole("button", { name: "Continue" }).click();

    await expect(page).toHaveURL(/\/app\/dashboard\?fakeChecks=all-ok$/);
    await expect(page.getByRole("heading", { name: "What are we getting done?" })).toBeVisible();
    await expect(page.locator("#dash-title")).toBeFocused();
    await expect(page.getByText("Sign in to keep your records")).toBeVisible();

    // The guest sign-in wrote users/{uid} in the emulator, not just in memory,
    // and Continue wrote the default Buddy profile on the same record.
    await expect
      .poll(async () => (await readUserRecord(uid)) !== null, {
        message: "users/{uid} should exist after the first sign-in",
      })
      .toBe(true);

    const record = await readUserRecord(uid);
    expect(record?.fields?.timeZone?.stringValue).toBeTruthy();
    expect(record?.fields?.createdAt?.timestampValue).toBeTruthy();
    const buddy = record?.fields?.buddy?.mapValue?.fields;
    expect(buddy?.userName?.stringValue).toBe("Friend");
    const avatar = buddy?.avatar?.mapValue?.fields;
    expect(avatar?.kind?.stringValue).toBe("eri");
    expect(avatar?.style).toBeUndefined();
    expect(avatar?.seed).toBeUndefined();
  });

  test("a returning account reloads on the dashboard without a detour", async ({ page }) => {
    await recordAppPaths(page);
    await page.goto("/app?fakeChecks=all-ok");

    await page.getByRole("button", { name: "Continue as guest" }).click();
    await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup/);
    const uid = await signedInUid(page);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL(/\/app\/dashboard/);

    await expect.poll(async () => (await readUserRecord(uid)) !== null).toBe(true);
    // Continue already wrote the defaults; store an Ada profile on this page's
    // own uid, so the reload is a returning account wherever it runs.
    await writeBuddyProfile(uid);

    // The account now has a Buddy profile, so this tab is a returning account.
    await page.reload();
    await expect(page.getByRole("heading", { name: "What are we getting done?" })).toBeVisible();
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
    await expect(page.getByRole("heading", { name: "Gemini Nano" })).toBeVisible();

    // The fake download needs the same click the real one does.
    await page.getByRole("button", { name: "Download" }).click();
    await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();
    await page.getByRole("button", { name: "Continue" }).click();

    await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup\?fakeChecks=needs-nano$/);
    await page.getByRole("button", { name: "Continue" }).click();

    await expect(page).toHaveURL(/\/app\/dashboard\?fakeChecks=needs-nano$/);
  });

  test("the sidebar collapses, survives a reload, and its links navigate", async ({ page }) => {
    await page.goto("/app?fakeChecks=all-ok");
    await page.getByRole("button", { name: "Continue as guest" }).click();
    await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup/);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL(/\/app\/dashboard/);

    const shell = page.locator(".shell");
    await expect(shell).not.toHaveAttribute("data-collapsed");
    await page.getByRole("button", { name: "Collapse sidebar" }).click();
    await expect(shell).toHaveAttribute("data-collapsed");
    await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();

    // The choice is this device's, so it survives a reload.
    await page.reload();
    await expect(page.locator(".shell")).toHaveAttribute("data-collapsed");
    await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();

    // The rail's destinations are real links, and the routines page shows.
    const routines = page.getByRole("link", { name: "Routines" });
    await expect(routines).toHaveAttribute("href", /^\/app\/routines/);
    await routines.click();
    await expect(page).toHaveURL(/\/app\/routines/);
    await expect(page.getByRole("heading", { name: "Routines" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "No routines yet" })).toBeVisible();
  });

  test("the phone drawer moves focus to the chosen page", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/app?fakeChecks=all-ok");
    await page.getByRole("button", { name: "Continue as guest" }).click();
    await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup/);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL(/\/app\/dashboard/);

    await page.getByRole("button", { name: "Menu" }).click();
    const drawer = page.getByRole("dialog", { name: "Menu" });
    await drawer.getByRole("link", { name: "Routines" }).click();

    await expect(page).toHaveURL(/\/app\/routines/);
    await expect(page.getByRole("heading", { name: "Routines" })).toBeVisible();
    // The drawer's focus restore must not leave the user on <body>.
    await expect(page.locator("#routines-title")).toBeFocused();
  });

  test("gate redirects replace history so Back leaves the app", async ({ page }) => {
    await page.goto("/");
    // Same reason as the first spec: the fake is the supported browser.
    await page.goto("/app/dashboard?fakeChecks=all-ok");
    await expect(page).toHaveURL(/\/app\/sign-in\?fakeChecks=all-ok$/);

    // Sign-in, Buddy setup and the dashboard are all replacements, not pushes.
    await page.getByRole("button", { name: "Continue as guest" }).click();
    await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup\?fakeChecks=all-ok$/);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL(/\/app\/dashboard\?fakeChecks=all-ok$/);

    // The brand goes to the dashboard itself, keeping the query, so it adds
    // no second entry for Back to land on.
    const historyLength = await page.evaluate(() => history.length);
    await page.getByRole("link", { name: "Dakoro, go to the dashboard" }).click();
    await expect(page).toHaveURL(/\/app\/dashboard(\?fakeChecks=all-ok)?$/);
    expect(await page.evaluate(() => history.length)).toBe(historyLength);

    await page.goBack();
    await expect(page).toHaveURL((url) => url.pathname === "/");
    await expect(page.getByRole("heading", { name: "Your quiet work buddy." })).toBeVisible();
  });

  test("a guest is reminded once per app open", async ({ page }) => {
    await page.goto("/app?fakeChecks=all-ok");
    await page.getByRole("button", { name: "Continue as guest" }).click();
    await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup/);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL(/\/app\/dashboard/);

    const reminder = page.getByText("You're working as a guest");
    await expect(reminder).toBeVisible();

    // A different page and back is still the same app open, so no repeat.
    await page.getByRole("link", { name: "Routines" }).click();
    await expect(page).toHaveURL(/\/app\/routines/);
    await page.getByRole("link", { name: "Dashboard", exact: true }).click();
    await expect(page).toHaveURL(/\/app\/dashboard/);
    await expect(reminder).toHaveCount(0);

    // A reload is a new app open, so the reminder returns.
    await page.reload();
    await expect(reminder).toBeVisible();
  });

  test("a guest signing in with a new Google account keeps every record", async ({ page }) => {
    await page.context().route("https://unpkg.com/**", (route) => route.abort());
    await page.goto("/app?fakeChecks=all-ok");
    await page.getByRole("button", { name: "Continue as guest" }).click();
    await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup/);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL(/\/app\/dashboard/);

    const uid = await signedInUid(page);
    await expect.poll(async () => (await readUserRecord(uid)) !== null).toBe(true);
    const zone = (await readUserRecord(uid))?.fields?.timeZone?.stringValue;
    expect(zone).toBeTruthy();
    await seedGuestRecords(uid);

    await addGoogleAccount(
      page,
      page.locator(".side__guest").getByRole("button", { name: "Sign in with Google" }),
      "new-guest@example.com",
      "New Guest",
    );

    // The link keeps the anonymized uid, so the reload comes back as Google
    // on the same account and the sidebar shows the address.
    await expect(page.locator(".side__account")).toContainText("new-guest@example.com");
    await expect(page).toHaveURL(/\/app\/dashboard/);
    expect(await signedInUid(page)).toBe(uid);

    expect((await listDocuments(`users/${uid}/sessions`)).length).toBe(3);
    expect((await listDocuments(`users/${uid}/activity`)).length).toBe(3);
    expect(await listDocuments(`users/${uid}/awards`)).toEqual(["first-anchor"]);
    // The guest's recorded zone is the account's zone; linking never rewrites it.
    expect((await readUserRecord(uid))?.fields?.timeZone?.stringValue).toBe(zone);
  });

  test("a guest signing in to an existing account is warned, then its records are deleted", async ({
    page,
  }) => {
    await page.context().route("https://unpkg.com/**", (route) => route.abort());
    await page.goto("/app?fakeChecks=all-ok");

    // Create the account this browser will later find, then sign out so the
    // same tab can become the guest holding the records that must go.
    await addGoogleAccount(
      page,
      page.getByRole("button", { name: "Continue with Google" }),
      "existing@example.com",
      "Existing",
    );
    await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup/);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL(/\/app\/dashboard/);
    const googleUid = await signedInUid(page);
    const googleZone = (await readUserRecord(googleUid))?.fields?.timeZone?.stringValue;
    await page.getByRole("button", { name: "Account: Existing" }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/app\/sign-in/);

    await expect(page.getByRole("button", { name: "Continue as guest" })).toBeEnabled();
    await page.getByRole("button", { name: "Continue as guest" }).click();
    await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup/);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL(/\/app\/dashboard/);

    const guestUid = await signedInUid(page);
    expect(guestUid).not.toBe(googleUid);
    await expect.poll(async () => (await readUserRecord(guestUid)) !== null).toBe(true);
    await seedGuestRecords(guestUid);

    const popupPromise = page.waitForEvent("popup");
    await page.locator(".side__guest").getByRole("button", { name: "Sign in with Google" }).click();
    const popup = await popupPromise;
    await waitForWidget(popup);
    await popup.locator(".js-reuse-account", { hasText: "existing@example.com" }).click();

    // The warning comes before anything changes.
    const warning = page.getByRole("alertdialog");
    await expect(warning).toBeVisible();
    await expect(warning).toContainText("This Google account already has Dakoro data");
    await expect(warning).toContainText("existing@example.com");
    await expect(warning).toContainText(/won't carry over, and will be deleted/);
    expect(await readDocument(`users/${guestUid}`)).not.toBeNull();
    expect((await listDocuments(`users/${guestUid}/sessions`)).length).toBe(3);

    await page.getByRole("button", { name: "Sign in and delete guest data" }).click();

    // The existing account opens and every guest record is gone; the
    // anonymous Auth user is left for Firebase's automatic clean-up.
    await expect(page.locator(".side__account").getByText("existing@example.com")).toBeVisible();
    expect(await signedInUid(page)).toBe(googleUid);
    // The existing account's own zone wins over the guest's.
    expect((await readUserRecord(googleUid))?.fields?.timeZone?.stringValue).toBe(googleZone);
    expect(await readDocument(`users/${guestUid}`)).toBeNull();
    for (const name of [
      "sessions",
      "sessionState",
      "routines",
      "activity",
      "awards",
      "routineState",
    ]) {
      expect(await listDocuments(`users/${guestUid}/${name}`)).toEqual([]);
    }
  });
});
