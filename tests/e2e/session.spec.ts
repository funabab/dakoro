import {
  buddyWindow,
  enterAsGuest,
  expect,
  setReading,
  shownNotifications,
  skipToWatching,
  startSession,
  stopSharing,
  test,
} from "./support/app";
import { finishedSession, listIds, readCollection } from "./support/firestore";

/**
 * On-screen sessions, start to finish (PRD 9.4, 9.6, 9.7), on the real app:
 * the real session machine, screen watcher, Firebase AI Logic calls and
 * Firestore records. The test browser's Prompt API, screen share and
 * notifications are stand-ins (tests/e2e/support); the cloud judge's answer
 * is set per test.
 */
test.describe("@session an on-screen session", () => {
  test("start, plan, share, nudge, back on task, and Buddy sees it finished", async ({
    page,
    judge,
    outside,
  }) => {
    judge.verdict = "done";
    judge.summary = "Paid the bill on the provider's page, with one short detour.";
    const uid = await enterAsGuest(page);
    await startSession(page, { goal: "Pay the electricity bill", mode: "Focused" });

    // Buddy's intro: the goal, the facts and the plan turn.
    await expect(page.getByText("Pay the electricity bill")).toBeVisible();
    await expect(page.getByText("This screen")).toBeVisible();
    await expect(page.getByText("25 min")).toBeVisible();
    await expect(page.getByText(/What's your plan\?/)).toBeVisible();

    // The plan is typed; Gemini Nano writes Buddy's reply on the device.
    await page.getByRole("textbox", { name: "Your plan" }).fill("Find the bill, then pay it");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByText("Sounds like a plan. I'm right here.")).toBeVisible();

    await page.getByRole("button", { name: "Share screen" }).click();
    await expect(page.getByRole("button", { name: "Open Buddy window" })).toBeVisible();
    await expect(page.getByText(/Watching for electricity bill/)).toBeVisible();
    await expect(page.getByRole("img", { name: "Buddy sees you on task" })).toBeVisible();

    // Two seconds off task in Focused (the e2e server's setting): one nudge,
    // and a notification because Buddy's window is closed.
    await setReading(page, "off-task");
    await expect(page.getByText("Looks like you've drifted. Still on it?")).toBeVisible();
    await expect(page.getByRole("img", { name: "Buddy is nudging you" })).toBeVisible();
    await expect
      .poll(async () => (await shownNotifications(page)).map((item) => item.title))
      .toEqual(["Looks like you've drifted. Still on it?"]);

    // Back on task: the nudge goes away by itself.
    await setReading(page, "on-task");
    await expect(page.getByText("Looks like you've drifted. Still on it?")).toHaveCount(0);

    // Chrome's "Stop sharing" ends the session early and runs the end flow.
    await stopSharing(page);
    await expect(page.getByRole("img", { name: "Completed" })).toBeVisible();
    await page.getByRole("button", { name: "Done" }).click();

    // A first session of any length earns Meet Buddy (PRD B.2). It is far
    // under the 10-minute minimum, so it earns nothing that counts sessions.
    await expect(page.getByText("Meet Buddy")).toBeVisible();
    await expect(page.getByText("First Anchor")).toHaveCount(0);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(
      page.getByText("This session is saved in this browser only. Sign in to keep it."),
    ).toBeVisible();
    await page.getByRole("button", { name: "Not now" }).click();
    await expect(page).toHaveURL(/\/app\/dashboard/);

    // What was stored: the verdict and summary, never the plan or the log.
    const record = await finishedSession(uid);
    expect(record).toMatchObject({
      goal: "Pay the electricity bill",
      outcome: "completed",
      verdict: "done",
      completionSource: "buddy",
      summary: judge.summary,
      planGiven: true,
    });
    expect(JSON.stringify(record)).not.toContain("Find the bill, then pay it");
    expect(Object.keys(record ?? {})).not.toContain("plan");
    expect(Object.keys(record ?? {})).not.toContain("log");

    // The screen was read on the device: frames went to Nano, and the one
    // request to the cloud judge carried text only (ship criterion S1).
    expect(await page.evaluate(() => window.__dakoroTest?.imagePrompts())).toBeGreaterThan(0);
    expect(judge.requests).toHaveLength(1);
    expect(judge.requests[0]).not.toContain("inlineData");
    expect(judge.requests[0]).not.toContain("image/");
    // The verdict is asked for with settings that never vary (review).
    expect(JSON.parse(judge.requests[0] ?? "{}").generationConfig).toMatchObject({
      temperature: 0,
      topK: 1,
      candidateCount: 1,
    });
    expect(outside).toEqual([]);
  });

  test("an unclear verdict asks, and Yes completes the session as confirmed by the user", async ({
    page,
    judge,
  }) => {
    judge.verdict = "unclear";
    judge.summary = "The log is too thin to tell.";
    const uid = await enterAsGuest(page);
    await startSession(page, { goal: "Read chapter 4" });
    await skipToWatching(page);

    await page.getByRole("button", { name: "End" }).click();
    await expect(
      page.getByText(/I couldn't confirm whether you finished\. Did you finish\?/),
    ).toBeVisible();
    await page.getByRole("button", { name: "Yes" }).click();
    await expect(page.getByRole("img", { name: "Completed" })).toBeVisible();
    // A completed session offers nothing more: no Extend, no Continue.
    await expect(page.getByRole("button", { name: /Extend|Continue for/ })).toHaveCount(0);

    await expect
      .poll(async () => (await readCollection(`users/${uid}/sessions`))[0])
      .toMatchObject({ outcome: "completed", completionSource: "user", verdict: "unclear" });
  });

  test("a cloud judge that fails still asks, and the session is never lost", async ({
    page,
    judge,
  }) => {
    judge.fails = true;
    const uid = await enterAsGuest(page);
    await startSession(page, { goal: "Read chapter 4" });
    await skipToWatching(page);

    await page.getByRole("button", { name: "End" }).click();
    await expect(page.getByText(/Did you finish\?/)).toBeVisible();
    await page.getByRole("button", { name: "Yes" }).click();
    await expect(page.getByRole("img", { name: "Completed" })).toBeVisible();
    await expect
      .poll(async () => (await readCollection(`users/${uid}/sessions`))[0]?.outcome)
      .toBe("completed");
  });

  test("not done: what got in the way, Continue with the time left, the whole screen again, then End", async ({
    page,
    judge,
  }) => {
    judge.verdict = "not-done";
    judge.summary = "The bill page was open for a moment, then a video site for the rest.";
    const uid = await enterAsGuest(page);
    await startSession(page, { goal: "Pay the electricity bill" });
    await skipToWatching(page);
    // Some of the session on task and some off it, so there is a log to show.
    await expect.poll(() => page.evaluate(() => window.__dakoroTest?.frames())).toBeGreaterThan(1);
    await setReading(page, "off-task");
    const before = (await page.evaluate(() => window.__dakoroTest?.frames())) ?? 0;
    await expect
      .poll(() => page.evaluate(() => window.__dakoroTest?.frames()))
      .toBeGreaterThan(before + 1);
    // Relaxed never nudges, however long the drift (PRD 9.6).
    await expect(page.getByText("Looks like you've drifted. Still on it?")).toHaveCount(0);

    await page.getByRole("button", { name: "End" }).click();
    await expect(page.getByText(/The bill page was open for a moment/)).toBeVisible();
    await page.getByRole("button", { name: "No" }).click();

    await expect(page.getByText("What got in the way?")).toBeVisible();
    await page.evaluate(() =>
      window.__dakoroTest?.setBuddyReply("A missing login code, that happens."),
    );
    await page.getByRole("textbox", { name: "What got in the way" }).fill("I lost the login code");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByText(/A missing login code, that happens\./)).toBeVisible();

    // Ended early, so the offer is Continue with the time that was left.
    await expect(page.getByText(/You have .+ left\./)).toBeVisible();
    await page.getByRole("button", { name: /^Continue/ }).click();
    await expect(
      page.getByText(/Share your whole screen again and we'll pick up with .+ left\./),
    ).toBeVisible();
    // The intro is not played again.
    await expect(page.getByText(/What's your plan\?/)).toHaveCount(0);
    await page.getByRole("button", { name: "Share screen" }).click();
    await expect(page.getByRole("button", { name: "Open Buddy window" })).toBeVisible();
    expect(await page.evaluate(() => window.__dakoroTest?.shares())).toBe(2);

    // Ending again, and this time End: recorded as Not completed.
    await page.getByRole("button", { name: "End" }).click();
    await page.getByRole("button", { name: "No" }).click();
    await page.getByRole("textbox", { name: "What got in the way" }).fill("Still no code");
    await page.getByRole("button", { name: "Send" }).click();
    await page.getByRole("button", { name: "End", exact: true }).click();
    await expect(page.getByRole("button", { name: "Done" })).toBeVisible();

    await expect
      .poll(async () => (await readCollection(`users/${uid}/sessions`))[0])
      .toMatchObject({ outcome: "not-completed", verdict: "not-done" });
    const [record] = await readCollection(`users/${uid}/sessions`);
    // The answer to "What got in the way?" is never stored (PRD 9.7).
    expect(JSON.stringify(record)).not.toContain("login code");
  });

  test("sharing a window is explained, and nothing ends until the user chooses", async ({
    page,
  }) => {
    await enterAsGuest(page);
    await startSession(page);
    // The user picks a window in Chrome's prompt, then the whole screen.
    await page.evaluate(() => window.__dakoroTest?.setShares(["window"]));
    await page.getByRole("button", { name: "Skip" }).click();
    await page.getByRole("button", { name: "Share screen" }).click();
    await expect(page.getByText("I need your whole screen, not a window or a tab.")).toBeVisible();
    await expect(page.getByRole("list", { name: /Choose Entire screen/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "End" })).toBeVisible();

    // Sharing the whole screen from there starts the session.
    await page.getByRole("button", { name: "Share screen" }).click();
    await expect(page.getByRole("button", { name: "Open Buddy window" })).toBeVisible();
  });
});

test.describe("@session sharing the wrong thing first", () => {
  test.use({ device: { share: "cancel" } });

  test("cancelling Chrome's prompt keeps Share screen and End, and End records nothing", async ({
    page,
  }) => {
    const uid = await enterAsGuest(page);
    await startSession(page);
    await page.getByRole("button", { name: "Skip" }).click();
    await page.getByRole("button", { name: "Share screen" }).click();
    await expect(page.getByRole("button", { name: "Share screen" })).toBeVisible();
    await page.getByRole("button", { name: "End" }).click();
    await expect(page.getByRole("heading", { name: "Session closed" })).toBeVisible();
    // Backing out before the session starts leaves no record (PRD 9.6).
    expect(await listIds(`users/${uid}/sessions`)).toEqual([]);
  });
});

test.describe("@session Buddy's window", () => {
  test.use({ device: { buddyWindow: "opens" } });

  test("shows the timer and the nudge, ends the session, and a nudge sends no notification while it is open", async ({
    page,
    judge,
  }) => {
    judge.verdict = "done";
    await enterAsGuest(page);
    await startSession(page, { goal: "Pay the electricity bill", mode: "Focused" });
    await skipToWatching(page);

    // It opened with the share, as the account's setting asks.
    const buddy = buddyWindow(page);
    await expect(buddy.getByRole("timer")).toBeVisible();
    await expect(buddy.getByText("Pay the electricity bill")).toBeVisible();

    await setReading(page, "off-task");
    await expect(buddy.getByText("Looks like you've drifted. Still on it?")).toBeVisible();
    // The window is how Buddy reaches the user, so no notification is sent.
    expect(await shownNotifications(page)).toEqual([]);

    // Closed, the next nudge arrives as a notification instead.
    await setReading(page, "on-task");
    await expect(page.getByText("Looks like you've drifted. Still on it?")).toHaveCount(0);
    await page.evaluate(() => window.__dakoroTest?.closeBuddyWindow());
    await setReading(page, "off-task");
    await expect.poll(async () => (await shownNotifications(page)).length).toBe(1);

    // And it can be opened again, and end the session from there.
    await page.getByRole("button", { name: "Open Buddy window" }).click();
    await buddyWindow(page).getByRole("button", { name: "End" }).click();
    await expect(page.getByRole("img", { name: "Completed" })).toBeVisible();
    // A finished session closes the window instead of leaving "00:00 End".
    await expect(page.getByTestId("buddy-window")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Done" })).toBeVisible();
  });
});

test.describe("@session one session at a time", () => {
  test("a second tab says a session is in progress, and a reload does not restart it", async ({
    page,
    context,
  }) => {
    await enterAsGuest(page);
    await startSession(page, { goal: "Pay the electricity bill" });
    await skipToWatching(page);

    // Another tab of the same account can't start one (PRD 9.4): the
    // composer says a session is in progress and names its goal.
    const second = await context.newPage();
    await second.goto("/app/dashboard");
    await expect(second.getByPlaceholder("A session is in progress")).toBeVisible();
    await expect(second.getByText("Pay the electricity bill")).toBeVisible();
    await expect(
      second.getByRole("textbox", { name: "What are you trying to get done?" }),
    ).toBeDisabled();
    // The Start session window says the same.
    await second.getByRole("button", { name: "Start session" }).first().click();
    await expect(
      second.getByRole("dialog").getByRole("heading", { name: "A session is in progress" }),
    ).toBeVisible();
    await second.close();

    // Leaving asks first; Keep going stays.
    await page.goBack();
    await expect(page.getByRole("heading", { name: "End this session?" })).toBeVisible();
    await page.getByRole("button", { name: "Keep going" }).click();
    await expect(page.getByRole("button", { name: "Open Buddy window" })).toBeVisible();

    // A reload ends this tab's part; the old goal is not started again.
    page.once("dialog", (dialog) => void dialog.accept());
    await page.reload();
    await expect(page.getByRole("heading", { name: "No session to show" })).toBeVisible();
  });
});

test.describe("@session losing the on-device model", () => {
  test("a model that can't be reloaded ends the session as a technical issue, never as unfinished", async ({
    page,
  }) => {
    const uid = await enterAsGuest(page);
    await startSession(page, { goal: "Pay the electricity bill" });
    await skipToWatching(page);
    await expect.poll(() => page.evaluate(() => window.__dakoroTest?.frames())).toBeGreaterThan(0);

    // Chrome removes the model: no frame may be read anywhere else.
    await page.evaluate(() => window.__dakoroTest?.setNano("unavailable"));
    await expect(
      page.getByText("A technical issue stopped this session. It won't count against you."),
    ).toBeVisible();

    await expect
      .poll(async () => (await readCollection(`users/${uid}/sessions`))[0]?.outcome)
      .toBe("technical-issue");
    const [record] = await readCollection(`users/${uid}/sessions`);
    expect(String(record?.technicalIssue ?? "")).not.toBe("");
    // It is in the activity log as a technical issue (PRD 9.12).
    await expect
      .poll(async () => (await readCollection(`users/${uid}/activity`)).map((entry) => entry.kind))
      .toContain("session-technical-issue");
  });
});

test.describe("@session an offline session", () => {
  test("waits for Start, never watches, and asks Did you finish at the end", async ({ page }) => {
    const uid = await enterAsGuest(page);
    await startSession(page, { goal: "Cook dinner from the new recipe", where: "offline" });

    await expect(page.getByText(/I'm not watching anything this time/)).toBeVisible();
    // Speaking the plan: Chrome listens, the words are never shown.
    await page.getByRole("button", { name: "Say it" }).click();
    await expect(page.getByText("Listening")).toBeVisible();
    await page.evaluate(() => window.__dakoroTest?.say("chop first, then the sauce"));
    await expect(page.getByText("Sounds like a plan. I'm right here.")).toBeVisible();
    await expect(page.getByText("chop first, then the sauce")).toHaveCount(0);

    await expect(page.getByRole("button", { name: "Share screen" })).toHaveCount(0);
    await page.getByRole("button", { name: "Start" }).click();
    await expect(page.getByText("Not watching")).toBeVisible();
    await expect(page.getByText(/Watching for/)).toHaveCount(0);

    await page.getByRole("button", { name: "End" }).click();
    await expect(page.getByText(/Did you finish\?/)).toBeVisible();
    // Ended with time on the clock, so Buddy does not say the time is up.
    await expect(page.getByText(/Time's up/)).toHaveCount(0);
    await page.getByRole("button", { name: "Yes" }).click();
    await expect(page.getByRole("img", { name: "Completed" })).toBeVisible();

    // The Completed mark shows as the record is being saved; wait for the save.
    await expect
      .poll(async () => (await readCollection(`users/${uid}/sessions`))[0])
      .toMatchObject({
        place: "offline",
        mode: null,
        outcome: "completed",
        completionSource: "user",
        planGiven: true,
      });
    // An offline session reads no screen at all.
    expect(await page.evaluate(() => window.__dakoroTest?.imagePrompts())).toBe(0);
    expect(await page.evaluate(() => window.__dakoroTest?.shares())).toBe(0);
  });
});
