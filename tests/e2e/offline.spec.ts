import { enterAsGuest, expect, test } from "./support/app";
import { readCollection, seedDailySessions, seedRoutine, thisMinute } from "./support/firestore";

/**
 * Offline mode (PRD 9.18): without the network there is no trusted time, so
 * nothing that records a time can happen; what is already loaded stays, and
 * everything works again when the connection returns, without a reload.
 */
test.describe("@offline losing and regaining the connection", () => {
  test("the notice shows, starting and routine actions wait, and it all comes back", async ({
    page,
    context,
  }) => {
    const uid = await enterAsGuest(page);
    await seedDailySessions(uid, 2);
    await seedRoutine(uid, {
      id: "later",
      name: "Later today",
      firstStart: thisMinute() + 45 * 60_000,
      createdAt: Date.now() - 60 * 60_000,
    });
    await page.reload();
    await expect(page.getByRole("button", { name: /2 day streak/ })).toBeVisible();
    // The lists show before the app-open checks have finished. Those checks
    // write the awards the seeded sessions earned, and the card for them is
    // the sign they are done: only then is "what was recorded" settled.
    await expect(page.getByRole("status", { name: "New awards" })).toBeVisible();
    const before = await readCollection(`users/${uid}/activity`);

    await context.setOffline(true);
    await expect(page.getByText("You're offline").first()).toBeVisible();
    await expect(
      page.getByRole("textbox", { name: "What are you trying to get done?" }),
    ).toBeDisabled();
    await expect(page.getByRole("button", { name: /^Skip Later today/ })).toBeDisabled();
    // What was loaded is still there, and unchanged.
    await expect(page.getByRole("button", { name: /2 day streak/ })).toBeVisible();

    // The other pages still open, and say what waits.
    await page.getByRole("link", { name: "Routines" }).click();
    await expect(page.getByText(/Joining, skipping, creating and editing wait/)).toBeVisible();
    await page.getByRole("link", { name: "Dashboard", exact: true }).click();

    await context.setOffline(false);
    // No reload: the notice goes and the composer works again.
    await expect(page.getByText("You're offline")).toHaveCount(0);
    await expect(
      page.getByRole("textbox", { name: "What are you trying to get done?" }),
    ).toBeEnabled();
    await expect(page.getByRole("button", { name: /^Skip Later today/ })).toBeEnabled();

    // Nothing was recorded while offline.
    expect(await readCollection(`users/${uid}/activity`)).toHaveLength(before.length);
  });
});
