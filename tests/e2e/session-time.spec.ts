import type { Page } from "@playwright/test";
import { enterAsGuest, expect, shownNotifications, test } from "./support/app";
import { readCollection, seedRoutine, thisMinute } from "./support/firestore";

/**
 * Sessions that reach their end time, and prompts nobody answers (PRD 9.5,
 * 9.7). A session's length is checked on Firestore's servers against the
 * time that really passed, so these cannot be hurried by moving the page's
 * clock: each joins a one-minute routine and waits the minute out. They are
 * the slow tests of the suite, and they run beside the others.
 */
test.describe.configure({ timeout: 180_000 });

/** A one-minute routine that is due right now, joined from the dashboard. */
async function joinOneMinuteRoutine(
  page: Page,
  uid: string,
  routine: { name: string; where: "on-screen" | "offline" },
) {
  await seedRoutine(uid, {
    id: "one-minute",
    name: routine.name,
    goal: routine.name,
    where: routine.where,
    mode: "relaxed",
    minutes: 1,
    firstStart: thisMinute(),
  });
  await page.reload();
  await page.getByRole("button", { name: `Join ${routine.name}` }).click();
  await expect(page).toHaveURL(/\/app\/session/);
  // Joining skips the three questions and goes straight to Buddy's intro.
  await expect(page.getByRole("heading", { name: routine.name })).toBeVisible();
}

test.describe("@session the end time", () => {
  test("time up, not done, and Extend carries on with the same share", async ({ page, judge }) => {
    judge.verdict = "not-done";
    judge.summary = "The notes were open, but nothing was written.";
    const uid = await enterAsGuest(page);
    await joinOneMinuteRoutine(page, uid, { name: "Write the summary", where: "on-screen" });
    await page.getByRole("button", { name: "Skip" }).click();
    await page.getByRole("button", { name: "Share screen" }).click();
    await expect(page.getByRole("button", { name: "Open Buddy window" })).toBeVisible();

    // The minute runs out by itself; the judge reads the whole log.
    await expect(page.getByText(/The notes were open, but nothing was written\./)).toBeVisible({
      timeout: 90_000,
    });
    await page.getByRole("button", { name: "No" }).click();
    await page.getByRole("textbox", { name: "What got in the way" }).fill("I kept rereading");
    await page.getByRole("button", { name: "Send" }).click();

    // At the end time the offer is Extend, with the account's default.
    await expect(page.getByRole("button", { name: "Extend", exact: true })).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Minutes" })).toHaveValue(/^10\b/);
    await page.getByRole("button", { name: "Extend", exact: true }).click();
    // Watching again, with no second share prompt.
    await expect(page.getByRole("button", { name: "Open Buddy window" })).toBeVisible();
    expect(await page.evaluate(() => window.__dakoroTest?.shares())).toBe(1);

    judge.verdict = "done";
    judge.summary = "Wrote the summary after the extension.";
    await page.getByRole("button", { name: "End" }).click();
    await expect(page.getByRole("img", { name: "Completed" })).toBeVisible();

    const [record] = await readCollection(`users/${uid}/sessions`);
    expect(record).toMatchObject({
      outcome: "completed",
      durationMinutes: 1,
      extensionsMinutes: [10],
      routineOccurrenceId: expect.stringMatching(/^one-minute_\d+$/),
    });
    // The judge was asked twice, and the second time read from the start.
    expect(judge.requests).toHaveLength(2);
    // The extension is in the activity log (PRD 9.12).
    await expect
      .poll(async () => (await readCollection(`users/${uid}/activity`)).map((entry) => entry.kind))
      .toContain("session-extended");
  });

  test("an offline session's time runs out: a notification, then Did you finish", async ({
    page,
  }) => {
    const uid = await enterAsGuest(page);
    await joinOneMinuteRoutine(page, uid, { name: "Stretch", where: "offline" });
    await page.getByRole("button", { name: "Skip" }).click();
    await page.getByRole("button", { name: "Start" }).click();
    await expect(page.getByText("Not watching")).toBeVisible();

    await expect(page.getByText(/Time's up\. Did you finish\?/)).toBeVisible({ timeout: 90_000 });
    await page.getByRole("button", { name: "Yes" }).click();
    await expect(page.getByRole("img", { name: "Completed" })).toBeVisible();

    const [record] = await readCollection(`users/${uid}/sessions`);
    expect(record).toMatchObject({ outcome: "completed", place: "offline", workedMinutes: 1 });
    // The tab was in view the whole time, so no "Time's up" notification.
    expect((await shownNotifications(page)).map((item) => item.tag)).not.toContain(
      "dakoro-time-up",
    );
  });
});

test.describe("@session an end prompt nobody answers", () => {
  // No Workers, so the session's timers run on the page and Playwright's
  // clock can move them (the app's own fallback, TECH-STACK 5.1).
  test.use({ device: { workers: false } });

  test("reminds after 5 minutes and records the session as Interrupted a minute later", async ({
    page,
    judge,
  }) => {
    judge.verdict = "unclear";
    const uid = await enterAsGuest(page);
    await page.clock.install();
    await page.getByRole("textbox", { name: "What are you trying to get done?" }).fill("Read");
    await expect(page.locator(".watch__names").first()).not.toBeEmpty();
    await page.locator(".composer").getByRole("button", { name: "Start session" }).click();
    await page.getByRole("button", { name: "Skip" }).click();
    await page.getByRole("button", { name: "Share screen" }).click();
    await expect(page.getByRole("button", { name: "Open Buddy window" })).toBeVisible();

    // Ended early, so no time has to pass before the prompt.
    await page.getByRole("button", { name: "End" }).click();
    await expect(page.getByText(/Did you finish\?/)).toBeVisible();

    await page.clock.fastForward("05:01");
    await expect
      .poll(async () => (await shownNotifications(page)).map((item) => item.tag))
      .toContain("dakoro-end-prompt");

    await page.clock.fastForward("01:01");
    await expect(
      page.getByText(
        "I didn't hear back, so I closed this session as interrupted. It doesn't count for or against you.",
      ),
    ).toBeVisible();
    await expect
      .poll(async () => (await readCollection(`users/${uid}/sessions`))[0]?.outcome)
      .toBe("interrupted");
    await expect
      .poll(async () => (await readCollection(`users/${uid}/activity`)).map((entry) => entry.kind))
      .toContain("session-interrupted");
  });
});
