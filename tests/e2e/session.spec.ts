import { expect, type Locator, type Page, test } from "@playwright/test";

/**
 * The session flow with the session fakes: no screen capture, model or
 * Firestore record, and a compressed nudge threshold (one second) so a real
 * off-task nudge can be watched. `?fakeChecks=all-ok` gets the gate past
 * onboarding; `?fakeSession=` swaps the session's adapters.
 */
async function signIn(page: Page, scenario = "default") {
  await page.goto(`/app?fakeChecks=all-ok&fakeSession=${scenario}`);
  await page.getByRole("button", { name: "Continue as guest" }).click();
  await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup/);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/app\/dashboard/);
}

async function startSession(
  page: Page,
  options: {
    scenario?: string;
    goal?: string;
    where?: "device" | "offline";
    mode?: "Relaxed" | "Focused";
  } = {},
) {
  const { scenario = "default", goal = "Pay the electricity bill" } = options;
  await signIn(page, scenario);
  await page.getByRole("textbox", { name: "What are you trying to get done?" }).fill(goal);
  if (options.where !== "offline") {
    // The dashboard prepares the key names a beat after typing stops; the
    // session must carry exactly those into "Watching for".
    await page.waitForFunction(
      () => (document.querySelector(".watch__names")?.children.length ?? 0) > 0,
    );
  }
  if (options.where === "offline") {
    await page.getByRole("button", { name: "Where: This device" }).click();
    await page.getByRole("menuitemradio", { name: /Offline/ }).click();
  }
  if (options.mode === "Focused") {
    await page.getByRole("button", { name: "Mode: Relaxed" }).click();
    await page.getByRole("menuitemradio", { name: /Focused/ }).click();
  }
  await page.locator(".composer").getByRole("button", { name: "Start session" }).click();
  await expect(page).toHaveURL(/\/app\/session/);
  await expect(page.locator(".ses")).toBeVisible();
}

/** Long enough that the session's two/three-line goal box must clip it. */
const LONG_GOAL =
  "Pay the electricity bill, sort out the meter reading before Friday, find the " +
  "old account number in the folder under the stairs, and ask the landlord about " +
  "the second meter that nobody has read since last winter.";

/**
 * A dialog must be fully on screen and on top. `toBeVisible()` passes for an
 * element below the viewport, and a Playwright click scrolls to it by script
 * even under React Aria's `overflow: hidden`; this uses the browser's own hit
 * test instead, the same check a mouse or a finger makes.
 */
async function expectDialogOnTop(
  dialog: Locator,
  where: string,
  { centred = false }: { centred?: boolean } = {},
) {
  await expect(dialog, `${where}: not in the viewport`).toBeInViewport();
  const box = await dialog.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    const target = document.elementFromPoint(
      rect.left + rect.width / 2,
      rect.top + rect.height / 2,
    );
    return {
      left: rect.left,
      right: rect.right,
      top: rect.top,
      bottom: rect.bottom,
      onTop: Boolean(target && node.contains(target)),
      width: window.innerWidth,
      height: window.innerHeight,
    };
  });
  expect(box.top, `${where}: starts above the viewport`).toBeGreaterThanOrEqual(0);
  expect(box.bottom, `${where}: runs past the bottom of the viewport`).toBeLessThanOrEqual(
    box.height,
  );
  expect(box.left, `${where}: starts left of the viewport`).toBeGreaterThanOrEqual(0);
  expect(box.right, `${where}: runs past the right of the viewport`).toBeLessThanOrEqual(box.width);
  if (centred) {
    expect(
      Math.abs((box.left + box.right) / 2 - box.width / 2),
      `${where}: not centred sideways`,
    ).toBeLessThanOrEqual(1);
  }
  expect(box.onTop, `${where}: the page covers the dialog`).toBe(true);
}

/** Clicks a control where it is; no scripted scroll-into-view. */
async function clickWhereItIs(page: Page, control: Locator, where: string) {
  await expect(control, `${where}: not in the viewport`).toBeInViewport();
  const point = await control.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const target = document.elementFromPoint(x, y);
    return { x, y, onTop: Boolean(target && node.contains(target)) };
  });
  expect(point.onTop, `${where}: covered by the page`).toBe(true);
  await page.mouse.click(point.x, point.y);
}

async function bridge(page: Page) {
  await page.waitForFunction(() => Boolean(window.__sessionFake));
}

async function emitFrame(page: Page, verdict: "on-task" | "off-task") {
  await page.evaluate((value) => window.__sessionFake?.emitFrame(value), verdict);
}

test("@session start, skip, share, nudge, stop sharing and the end flow", async ({ page }) => {
  await startSession(page, { scenario: "done", mode: "Focused", goal: "Pay the electricity bill" });

  // The intro: title, goal, facts and the plan question; no transcript.
  await expect(page.getByText("Pay the electricity bill")).toBeVisible();
  await expect(page.getByText("This screen")).toBeVisible();
  await expect(page.getByText("25 min")).toBeVisible();
  await expect(page.getByText("Focused", { exact: true })).toBeVisible();
  await expect(page.getByText(/What's your plan\?/)).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Your plan" })).toBeVisible();

  // Skip the plan, then share the whole screen (fake).
  await page.getByRole("button", { name: "Skip" }).click();
  await page.getByRole("button", { name: "Share screen" }).click();
  await expect(page.getByRole("button", { name: "Open Buddy window" })).toBeVisible();
  await expect(page.getByText(/Watching for pay electricity bill/)).toBeVisible();
  await expect(page.getByRole("img", { name: "Buddy sees you on task" })).toBeVisible();
  await bridge(page);

  // One off-task frame is curious; a second after the threshold is a nudge.
  await emitFrame(page, "off-task");
  await expect(page.getByRole("img", { name: "Buddy noticed something off task" })).toBeVisible();
  await page.waitForTimeout(1150);
  await emitFrame(page, "off-task");
  await expect(page.getByText("Looks like you've drifted. Still on it?")).toBeVisible();
  await expect(page.getByRole("img", { name: "Buddy is nudging you" })).toBeVisible();
  expect(await page.evaluate(() => window.__sessionFake?.spoken())).toEqual([
    "Looks like you've drifted. Still on it?",
  ]);
  expect(await page.evaluate(() => window.__sessionFake?.notifications())).toEqual(["nudge"]);

  // Back on task clears the nudge without a second sound.
  await emitFrame(page, "on-task");
  await expect(page.getByText("Looks like you've drifted. Still on it?")).toHaveCount(0);

  // Stopping the share runs the end flow: the judge, Buddy's praise, the
  // save, then the guest reminder because this browser is a guest.
  await page.evaluate(() => window.__sessionFake?.emitShareStopped());
  await expect(page.getByText("You did it. Bill paid.")).toBeVisible();
  expect(await page.evaluate(() => window.__sessionFake?.finishes())).toBe(1);
  await page.getByRole("button", { name: "Done" }).click();
  await expect(
    page.getByText("This session is saved in this browser only. Sign in to keep it."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(page).toHaveURL(/\/app\/dashboard/);
});

test("@session streamed captions follow the voice and the stage stays put", async ({ page }) => {
  await startSession(page, { scenario: "streaming", goal: "Pay the electricity bill" });
  await bridge(page);
  await page.getByRole("textbox", { name: "Your plan" }).fill("read the chapter");
  await page.getByRole("button", { name: "Send" }).click();

  // Both sentences are written and queued; none has started audio yet.
  await page.waitForFunction(() => window.__sessionFake?.voiceQueued().length === 2);
  await expect(page.getByRole("button", { name: "Share screen" })).toBeVisible();
  expect(await page.evaluate(() => window.__sessionFake?.caption())).toBe("");

  const face = await page.locator(".stage__face").boundingBox();
  const slot = await page.locator(".stage__slot").boundingBox();

  // The first sentence starts: it is captioned, the second is not shown.
  await page.evaluate(() => window.__sessionFake?.playNextVoice());
  await expect(page.locator(".stage__say")).toContainText("So that's the plan.");
  await expect(page.locator(".stage__say")).not.toContainText("Share your whole screen");
  expect(await page.evaluate(() => window.__sessionFake?.caption())).toBe("So that's the plan.");

  // The second starts: the whole reply is now captioned, and nothing moved.
  await page.evaluate(() => window.__sessionFake?.playNextVoice());
  await expect(page.locator(".stage__say")).toContainText(
    "So that's the plan. Share your whole screen and I'll start.",
  );
  const faceAfter = await page.locator(".stage__face").boundingBox();
  const slotAfter = await page.locator(".stage__slot").boundingBox();
  expect(faceAfter?.x).toBe(face?.x);
  expect(faceAfter?.y).toBe(face?.y);
  expect(slotAfter?.x).toBe(slot?.x);
  expect(slotAfter?.y).toBe(slot?.y);
});

test("@session End stops a streamed reply's queued speech", async ({ page }) => {
  await startSession(page, { scenario: "streaming", goal: "Pay the electricity bill" });
  await bridge(page);
  await page.getByRole("textbox", { name: "Your plan" }).fill("read the chapter");
  await page.getByRole("button", { name: "Send" }).click();
  await page.waitForFunction(() => window.__sessionFake?.voiceQueued().length === 2);
  // The Share screen and End are usable from their first frame: the slot must
  // not fade them in, so a screenshot never catches them dimmed.
  await expect(page.locator(".stage__slot .ses-actions")).toHaveCSS("animation-name", "none");

  await page.evaluate(() => window.__sessionFake?.playNextVoice());
  await expect(page.locator(".stage__say")).toContainText("So that's the plan.");

  // End clears the second, already-queued line and the caption with it.
  // Before the session starts, End closes it without a record (PRD 9.4).
  await page.getByRole("button", { name: "End" }).click();
  await expect(page.getByRole("heading", { name: "Session closed" })).toBeVisible();

  // Playing the queue now must start nothing: End cleared the second line.
  await page.evaluate(() => window.__sessionFake?.playNextVoice());
  expect(await page.evaluate(() => window.__sessionFake?.voiceStarted())).toEqual([
    "So that's the plan.",
  ]);
  expect(await page.evaluate(() => window.__sessionFake?.caption())).toBe("");
});

test("@session End stops a reply the model is still writing", async ({ page }) => {
  await startSession(page, { scenario: "streaming-end", goal: "Pay the electricity bill" });
  await bridge(page);
  await page.getByRole("textbox", { name: "Your plan" }).fill("read the chapter");
  await page.getByRole("button", { name: "Send" }).click();

  // The first sentence is out and queued; the model is still writing the rest.
  await page.waitForFunction(() => window.__sessionFake?.voiceQueued().length === 1);
  await page.getByRole("button", { name: "End", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Session closed" })).toBeVisible();

  // The scenario held the second chunk until now. An abandoned reply must not
  // take it: it would otherwise reach the voice after the session ended.
  await page.evaluate(() => window.__sessionFake?.releaseStream());
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => window.__sessionFake?.spoken())).toEqual([
    "So that's the plan.",
  ]);
  expect(await page.evaluate(() => window.__sessionFake?.voiceQueued())).toEqual([]);
  expect(await page.evaluate(() => window.__sessionFake?.caption())).toBe("");

  // The queued first sentence was cleared too, so nothing starts after End.
  await page.evaluate(() => window.__sessionFake?.playNextVoice());
  expect(await page.evaluate(() => window.__sessionFake?.voiceStarted())).toEqual([]);
});

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const) {
  for (const scheme of ["light", "dark"] as const) {
    test.describe(`@session dialogs at ${viewport.width}, ${scheme}`, () => {
      test.use({ viewport, colorScheme: scheme });

      test("asks before leaving a running session", async ({ page }) => {
        await startSession(page, { goal: LONG_GOAL });

        // The goal's "Show all" dialog: on screen and on top, Escape closes it.
        await clickWhereItIs(page, page.getByRole("button", { name: "Show all" }), "Show all");
        const goalDialog = page.getByRole("dialog", { name: "Your goal" });
        await expectDialogOnTop(goalDialog, "goal dialog");
        await page.keyboard.press("Escape");
        await expect(goalDialog).toHaveCount(0);

        await page.getByRole("button", { name: "Skip" }).click();
        await page.getByRole("button", { name: "Share screen" }).click();
        await expect(page.getByRole("button", { name: "Open Buddy window" })).toBeVisible();

        // Escape keeps going, the same as Keep going.
        await page.evaluate(() => window.history.back());
        const dialog = page.getByRole("alertdialog");
        await expectDialogOnTop(dialog, "leave dialog", { centred: true });
        await expect(page.getByRole("heading", { name: "End this session?" })).toBeInViewport();
        await page.keyboard.press("Escape");
        await expect(dialog).toHaveCount(0);
        await expect(page).toHaveURL(/\/app\/session/);
        await expect(page.getByRole("button", { name: "Open Buddy window" })).toBeVisible();

        // Keep going restores the session.
        await page.evaluate(() => window.history.back());
        await expectDialogOnTop(dialog, "leave dialog", { centred: true });
        await clickWhereItIs(page, page.getByRole("button", { name: "Keep going" }), "Keep going");
        await expect(page).toHaveURL(/\/app\/session/);
        await expect(page.getByRole("button", { name: "Open Buddy window" })).toBeVisible();

        // End session goes to the dashboard.
        await page.evaluate(() => window.history.back());
        await expectDialogOnTop(dialog, "leave dialog", { centred: true });
        await clickWhereItIs(
          page,
          page.getByRole("button", { name: "End session" }),
          "End session",
        );
        await expect(page).toHaveURL(/\/app\/dashboard/);
      });
    });
  }
}

test("@session a finished session is not restarted by Back", async ({ page }) => {
  await startSession(page, { scenario: "done", goal: "Pay the bill" });
  await page.getByRole("button", { name: "Skip" }).click();
  await page.getByRole("button", { name: "Share screen" }).click();
  await page.getByRole("button", { name: "End" }).click();
  await expect(page.getByText("You did it. Bill paid.")).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(
    page.getByText("This session is saved in this browser only. Sign in to keep it."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(page).toHaveURL(/\/app\/dashboard/);

  await page.goBack();
  await expect(page.getByRole("heading", { name: "No session to show" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Session with Buddy" })).toHaveCount(0);
  await expect(page.getByText("Pay the bill")).toHaveCount(0);
});

test("@session a reload mid-session does not restart the intro", async ({ page }) => {
  await startSession(page, { goal: "Pay the bill" });
  await page.getByRole("button", { name: "Skip" }).click();
  await page.getByRole("button", { name: "Share screen" }).click();
  await expect(page.getByRole("button", { name: "Open Buddy window" })).toBeVisible();

  page.once("dialog", async (dialog) => {
    expect(dialog.type()).toBe("beforeunload");
    await dialog.accept();
  });
  await page.reload();

  await expect(page.getByRole("heading", { name: "No session to show" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Session with Buddy" })).toHaveCount(0);
});

test("@session an offline session waits for Start and never watches", async ({ page }) => {
  await startSession(page, { where: "offline", goal: "Cook dinner from the new recipe" });

  await expect(page.getByText(/I'm not watching anything this time/)).toBeVisible();
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(page.getByText("Press Start when you're ready.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Share screen" })).toHaveCount(0);

  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByRole("button", { name: "Open Buddy window" })).toBeVisible();
  await expect(page.getByText("Not watching")).toBeVisible();
  await expect(page.getByText(/Watching for/)).toHaveCount(0);
  await expect(page.getByRole("img", { name: /Buddy sees you/ })).toHaveCount(0);

  await page.getByRole("button", { name: "End" }).click();
  await expect(page.getByText("Time's up. Did you finish?")).toBeVisible();
  await page.getByRole("button", { name: "Yes" }).click();
  await expect(page.getByRole("button", { name: "Done" })).toBeVisible();
  await bridge(page);
  expect(await page.evaluate(() => window.__sessionFake?.finishes())).toBe(1);
});

test("@session a second tab says a session is in progress", async ({ page }) => {
  await startSession(page, { scenario: "in-progress" });

  await expect(page.getByRole("heading", { name: "A session is in progress" })).toBeVisible();
  await expect(page.getByText(/another tab or on another device/)).toBeVisible();
  await bridge(page);

  // The running session ends: the slot frees and this tab can start.
  await page.evaluate(() => window.__sessionFake?.emitSlotChanged(false));
  await expect(page.getByRole("heading", { name: "Ready when you are" })).toBeVisible();
  await page.getByRole("button", { name: "Start" }).click();
  await expect(page.getByText(/What's your plan\?/)).toBeVisible();
});

test("@session Buddy's window open and closed changes how a nudge arrives", async ({ page }) => {
  await startSession(page, { scenario: "pip", mode: "Focused", goal: "Pay the bill" });
  await page.getByRole("button", { name: "Skip" }).click();
  await page.getByRole("button", { name: "Share screen" }).click();
  await expect(page.getByRole("button", { name: "Open Buddy window" })).toBeVisible();
  await bridge(page);

  await page.getByRole("button", { name: "Open Buddy window" }).click();
  expect(await page.evaluate(() => window.__sessionFake?.pipOpen())).toBe(true);

  // With the window open, the first nudge is spoken but not notified.
  await emitFrame(page, "off-task");
  await page.waitForTimeout(1150);
  await emitFrame(page, "off-task");
  await expect(page.getByText("Looks like you've drifted. Still on it?")).toBeVisible();
  expect(await page.evaluate(() => window.__sessionFake?.notifications())).toEqual([]);

  // Closed: back on task clears the nudge, and the next one notifies.
  await page.evaluate(() => window.__sessionFake?.closePip());
  expect(await page.evaluate(() => window.__sessionFake?.pipOpen())).toBe(false);
  await emitFrame(page, "on-task");
  await expect(page.getByText("Looks like you've drifted. Still on it?")).toHaveCount(0);
  await emitFrame(page, "off-task");
  await page.waitForTimeout(1150);
  await emitFrame(page, "off-task");
  await expect(page.getByText("Looks like you've drifted. Still on it?")).toBeVisible();
  expect(await page.evaluate(() => window.__sessionFake?.notifications())).toEqual(["nudge"]);
});

test("@session a window or tab share is explained, with Share again and End", async ({ page }) => {
  await startSession(page, { scenario: "wrong-surface", goal: "Pay the bill" });
  await page.getByRole("button", { name: "Skip" }).click();
  await page.getByRole("button", { name: "Share screen" }).click();

  await expect(page.getByText("I need your whole screen, not a window or a tab.")).toBeVisible();
  await expect(page.getByRole("list", { name: /Choose Entire screen/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Share screen" })).toBeVisible();
  await expect(page.getByRole("button", { name: "End" })).toBeVisible();
});

test("@session the offline chip comes and goes without moving the stage", async ({ page }) => {
  await startSession(page, { goal: "Pay the bill" });
  await page.getByRole("button", { name: "Skip" }).click();
  await page.getByRole("button", { name: "Share screen" }).click();
  await expect(page.getByRole("button", { name: "Open Buddy window" })).toBeVisible();

  const face = await page.locator(".stage__face").boundingBox();
  await page.context().setOffline(true);
  await expect(page.getByText(/This session saves when you're back/)).toBeVisible();
  const shown = await page.locator(".stage__face").boundingBox();
  expect(shown?.x).toBe(face?.x);
  expect(shown?.y).toBe(face?.y);

  await page.context().setOffline(false);
  await expect(page.getByText(/This session saves when you're back/)).toHaveCount(0);
});

/**
 * The end flow (PRD 9.7) with the session fakes. `page.clock` is installed
 * before navigation, so the 25-minute timer, the 5-minute reminder and the
 * 1-minute interruption all run in milliseconds without a real wait.
 */
async function reachWatchingWithClock(
  page: Page,
  scenario: string,
  goal = "Pay the electricity bill",
) {
  await page.clock.install();
  await startSession(page, { scenario, goal });
  await page.getByRole("button", { name: "Skip" }).click();
  await page.getByRole("button", { name: "Share screen" }).click();
  await expect(page.getByRole("button", { name: "Open Buddy window" })).toBeVisible();
  await bridge(page);
}

test("@session-end the done path praises, saves and then reminds the guest", async ({ page }) => {
  await reachWatchingWithClock(page, "done");

  await page.clock.fastForward("25:00");
  await expect(page.getByText("You did it. Bill paid.")).toBeVisible();
  await expect(page.getByRole("img", { name: "Completed" })).toBeVisible();
  expect(await page.evaluate(() => window.__sessionFake?.finishes())).toBe(1);

  await page.getByRole("button", { name: "Done" }).click();
  await expect(
    page.getByText("This session is saved in this browser only. Sign in to keep it."),
  ).toBeVisible();
  // The reminder runs the same upgrade flow as the sidebar card, so signing
  // in is offered here rather than disabled as "Coming soon".
  await expect(page.getByRole("button", { name: "Sign in with Google" })).toBeEnabled();
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(page).toHaveURL(/\/app\/dashboard/);
});

test("@session-end a guest links Google from the reminder and keeps the account", async ({
  page,
}) => {
  await reachWatchingWithClock(page, "done");
  await page.clock.fastForward("25:00");
  await expect(page.getByText("You did it. Bill paid.")).toBeVisible();

  await page.getByRole("button", { name: "Done" }).click();
  await expect(
    page.getByText("This session is saved in this browser only. Sign in to keep it."),
  ).toBeVisible();
  await page.clock.resume();

  // A new Google account links to the anonymous user, so the page reloads
  // signed in with the address the widget chose.
  const popupPromise = page.waitForEvent("popup");
  await page.getByRole("button", { name: "Sign in with Google" }).click();
  const popup = await popupPromise;
  await popup.waitForURL(/\/emulator\/auth\/handler/);
  await popup.waitForLoadState("load");
  await popup.getByRole("button", { name: "Add new account" }).click();
  await popup.locator("#email-input").fill("session-end@example.com");
  await popup.locator("#display-name-input").fill("Session End");
  await popup.locator("#sign-in").click();

  // The page reloads without the finished session; the dashboard shows the
  // linked address in the sidebar.
  await page.getByRole("button", { name: "Back to dashboard" }).click();
  await expect(page).toHaveURL(/\/app\/dashboard/);
  await expect(page.locator(".side__account")).toContainText("session-end@example.com");
});

test("@session-end an unclear verdict asks, and Yes completes the session", async ({ page }) => {
  await reachWatchingWithClock(page, "unclear");

  await page.clock.fastForward("25:00");
  await expect(
    page.getByText(/I couldn't confirm whether you finished\. Did you finish\?/),
  ).toBeVisible();
  await page.getByRole("button", { name: "Yes" }).click();
  await expect(page.getByText("You did it. Bill paid.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Done" })).toBeVisible();
  expect(await page.evaluate(() => window.__sessionFake?.finishes())).toBe(1);
});

test("@session-end not done → what got in the way → Extend → done", async ({ page }) => {
  await reachWatchingWithClock(page, "not-done-then-done");

  // A few frames, so the "what Buddy saw" strip has a log to draw.
  await emitFrame(page, "off-task");
  await page.clock.fastForward("06:00");
  await emitFrame(page, "on-task");
  await page.clock.fastForward("04:00");

  await page.clock.fastForward("15:00");
  await expect(
    page.getByText(
      /I saw the bill page, then YouTube for most of the rest\. Did you actually finish/,
    ),
  ).toBeVisible();
  await expect(page.getByRole("img", { name: /What Buddy saw/ })).toBeVisible();
  await page.getByRole("button", { name: "No" }).click();
  await expect(page.getByText("What got in the way?")).toBeVisible();
  await page
    .getByRole("textbox", { name: "What got in the way" })
    .fill("The login code never arrived.");
  await page.getByRole("button", { name: "Send" }).click();

  await expect(
    page.getByText(/A missing login code, that happens\. Want to keep going\?/),
  ).toBeVisible();
  await page.getByRole("button", { name: "Extend", exact: true }).click();
  await expect(page.getByRole("button", { name: "Open Buddy window" })).toBeVisible();

  // The extension runs the end flow again and the judge reads the whole log.
  await page.clock.fastForward("10:00");
  await expect(page.getByText("You did it. Bill paid.")).toBeVisible();
  expect(await page.evaluate(() => window.__sessionFake?.finishes())).toBe(1);
});

test("@session-end ending early Continues and asks for the whole screen again", async ({
  page,
}) => {
  await startSession(page, { scenario: "not-done" });
  await page.getByRole("button", { name: "Skip" }).click();
  await page.getByRole("button", { name: "Share screen" }).click();
  await expect(page.getByRole("button", { name: "Open Buddy window" })).toBeVisible();
  await bridge(page);

  await page.getByRole("button", { name: "End" }).click();
  await expect(page.getByText(/I saw the bill page, then YouTube/)).toBeVisible();
  await page.getByRole("button", { name: "No" }).click();
  await page
    .getByRole("textbox", { name: "What got in the way" })
    .fill("The login code never arrived.");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText(/A missing login code, that happens/)).toBeVisible();
  await expect(page.getByText(/Want to keep going\? You have \d+ minutes left\./)).toBeVisible();
  expect(await page.evaluate(() => window.__sessionFake?.finishes())).toBe(0);

  await page.getByRole("button", { name: /^Continue/ }).click();
  // The re-share step is not a second intro: Buddy says what happens and
  // the clock keeps the time left instead of the full duration.
  await expect(
    page.getByText(/Share your whole screen again and we'll pick up with \d+ minutes? left\./),
  ).toBeVisible();
  await expect(page.getByText(/What's your plan\?/)).toHaveCount(0);
  // No time had run here, so the line says 25 minutes and the clock agrees;
  // SessionScreen.test.tsx proves an early end shows the time that is left.
  await expect(page.getByRole("timer")).toBeVisible();
  await expect(page.getByRole("button", { name: "Share screen" })).toBeVisible();
  await page.getByRole("button", { name: "Share screen" }).click();
  await expect(page.getByRole("button", { name: "Open Buddy window" })).toBeVisible();
  expect(await page.evaluate(() => window.__sessionFake?.finishes())).toBe(0);
});

test("@session-end an unanswered prompt reminds at 5 minutes, then interrupts at 6", async ({
  page,
}) => {
  await reachWatchingWithClock(page, "unclear");

  await page.clock.fastForward("25:00");
  await expect(page.getByText(/Did you finish\?/)).toBeVisible();

  await page.clock.fastForward("05:01");
  await expect
    .poll(async () => page.evaluate(() => window.__sessionFake?.notifications()))
    .toContain("end-prompt-reminder");
  expect(await page.evaluate(() => window.__sessionFake?.finishes())).toBe(0);

  await page.clock.fastForward("01:01");
  await expect(
    page.getByText(
      "I didn't hear back, so I closed this session as interrupted. It doesn't count for or against you.",
    ),
  ).toBeVisible();
  await expect.poll(async () => page.evaluate(() => window.__sessionFake?.finishes())).toBe(1);
});

test("@session-end the awards moment bursts confetti once, then releases it", async ({ page }) => {
  await reachWatchingWithClock(page, "awards");
  await page.clock.fastForward("25:00");
  await expect(page.getByText("You did it. Bill paid.")).toBeVisible();

  // Count the canvases added, not the module loads: a second burst would
  // reuse the cached module, so one request alone proves nothing.
  await page.evaluate(() => {
    const tracked = window as unknown as { __awardCanvases?: number };
    tracked.__awardCanvases = 0;
    new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node instanceof HTMLCanvasElement && node.classList.contains("award-confetti")) {
            tracked.__awardCanvases = (tracked.__awardCanvases ?? 0) + 1;
          }
        }
      }
    }).observe(document.body, { childList: true, subtree: true });
  });
  await page.getByRole("button", { name: "Done" }).click();

  await expect(page.getByText("3 new awards")).toBeVisible();
  await expect(page.getByText("First Anchor")).toBeVisible();
  await expect(page.locator("canvas.award-confetti")).toHaveCount(1);
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { __awardCanvases?: number }).__awardCanvases ?? 0),
    )
    .toBe(1);

  // The burst finishes and everything it used is let go, with no second one.
  await page.waitForTimeout(5000);
  await expect(page.locator("canvas.award-confetti")).toHaveCount(0);
  expect(
    await page.evaluate(
      () => (window as unknown as { __awardCanvases?: number }).__awardCanvases ?? 0,
    ),
  ).toBe(1);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(
    page.getByText("This session is saved in this browser only. Sign in to keep it."),
  ).toBeVisible();
});

test("@session-end reduced motion shows the awards with no confetti", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await reachWatchingWithClock(page, "awards");
  await page.clock.fastForward("25:00");
  await expect(page.getByText("You did it. Bill paid.")).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();

  await expect(page.getByText("3 new awards")).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.locator("canvas.award-confetti")).toHaveCount(0);
});
