import { OCR_ASSET_FILES } from "../../src/lib/ocr/assets";
import {
  enterAsGuest,
  expect,
  shownNotifications,
  signedInUid,
  startSession,
  test,
} from "./support/app";
import { finishedSession } from "./support/firestore";

/**
 * A device without Gemini Nano (PRD 8.2, 9.1, 9.4, 9.6, 9.7). The app is
 * the real one: its device checks, its gate, its text-reader engine, its
 * redactor and its cloud provider all run. What the test browser lacks is
 * stood in for at the edges: there is no Prompt API, the text reader's
 * worker is one that answers with the words a spec puts on the screen, and
 * the cloud model's replies are given at the network.
 */
const DRIFT_LINE = "I noticed you've drifted. Come back to it when you're ready, or end here.";

// Onboarding and a watched session in one journey: more than the default budget.
test.describe.configure({ timeout: 120_000 });

function expectTextOnly(bodies: readonly string[]) {
  for (const body of bodies) {
    expect(body).not.toMatch(/inlineData|inline_data|fileData|image\/|base64|mimeType/);
    const parts = (
      JSON.parse(body) as { contents: { parts: Record<string, unknown>[] }[] }
    ).contents.flatMap((content) => content.parts);
    for (const part of parts) expect(Object.keys(part)).toEqual(["text"]);
  }
}

test.describe("@onboarding a device without Gemini Nano", () => {
  test.use({ device: { nano: "none" } });

  test("is told what is sent, downloads the text reader and reaches the dashboard", async ({
    page,
    cloud,
  }) => {
    await page.goto("/app");
    // Not blocked: sign-in comes first, as on any device.
    await page.getByRole("button", { name: "Continue as guest" }).click();

    await expect(page).toHaveURL(/\/app\/onboarding\/cloud-notice$/);
    await expect(
      page.getByRole("heading", { name: "How Buddy reads your screen here" }),
    ).toBeFocused();
    await expect(page.getByText("No picture of your screen is ever sent.")).toBeVisible();
    await expect(page.getByText("The words go to Google's Gemini, as text")).toBeVisible();
    await expect(page.getByText("Some things can't be taken out")).toBeVisible();
    await expect(page.getByText("Buddy doesn't chat here")).toBeVisible();
    // The notice is not skippable: the dashboard is not reachable around it.
    await page.goto("/app/dashboard");
    await expect(page).toHaveURL(/\/app\/onboarding\/cloud-notice$/);
    await page.getByRole("button", { name: "I understand" }).click();

    await expect(page).toHaveURL(/\/app\/onboarding\/reader-download$/);
    await expect(page.getByRole("heading", { name: "Text reader" })).toBeFocused();
    await expect(page.getByText("Step 1 of 4")).toBeVisible();
    const bar = page.getByRole("progressbar", { name: "Text reader download" });
    await page.getByRole("button", { name: "Download" }).click();
    await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();
    await expect(bar).toHaveAttribute("aria-valuenow", "100");
    await page.getByRole("button", { name: "Continue" }).click();

    // The step above was given small bodies for the big files; the real
    // ones must still be there for a real device to fetch.
    for (const file of OCR_ASSET_FILES) {
      const response = await page.request.fetch(file.url, { method: "HEAD" });
      expect(response.status(), file.url).toBe(200);
    }

    // Never Gemini Nano's download on this device.
    await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup$/);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL(/\/app\/dashboard$/);

    // Both are remembered: the next open goes straight in.
    await page.reload();
    await expect(page.getByRole("heading", { name: "What are we getting done?" })).toBeVisible();
    await expect(page).toHaveURL(/\/app\/dashboard$/);
    // Onboarding itself sends nothing to the cloud model.
    expect(cloud.all).toEqual([]);
  });
});

test.describe("@onboarding a browser that is not desktop Chrome and has no Gemini Nano", () => {
  test.use({ device: { nano: "unavailable", desktopChrome: false } });

  test("still gets the block screen, not the cloud reader", async ({ page }) => {
    await page.goto("/app");
    await expect(page.getByRole("heading", { name: "Gemini Nano can't run here" })).toBeFocused();
    await page.goto("/app/onboarding/cloud-notice");
    await expect(page.getByRole("heading", { name: "Gemini Nano can't run here" })).toBeVisible();
  });
});

test.describe("@session an on-screen session without Gemini Nano", () => {
  test.use({ device: { nano: "none" } });

  async function enter(page: Parameters<typeof enterAsGuest>[0]) {
    await page.goto("/app");
    await page.getByRole("button", { name: "Continue as guest" }).click();
    await page.getByRole("button", { name: "I understand" }).click();
    await page.getByRole("button", { name: "Download" }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page).toHaveURL(/\/app\/onboarding\/buddy-setup$/);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("heading", { name: "What are we getting done?" })).toBeVisible();
  }

  test("reads the screen as redacted text in the cloud, with no conversation and no image", async ({
    page,
    cloud,
    judge,
  }) => {
    judge.verdict = "not-done";
    judge.summary = "Mostly on the bill, then some videos.";
    cloud.keyNames = ["electricity bill", "Northfield Bank"];
    await enter(page);

    // The key names come from the cloud, from the goal alone.
    await startSession(page, { goal: "Pay the electricity bill", mode: "Focused" });
    expect(cloud.keyNameRequests).toHaveLength(1);
    expect(cloud.keyNameRequests[0]).toContain("Pay the electricity bill");

    // Buddy says what is sent and asks for no plan: Share is the next thing.
    await expect(page.getByText(/No picture of your screen is ever sent\./)).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Your plan" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Skip" })).toHaveCount(0);
    await page.getByRole("button", { name: "Share screen" }).click();
    await expect(page.getByRole("button", { name: "Open Buddy window" })).toBeVisible();

    // The first reading: redacted text, with the goal and the key names.
    await expect.poll(() => cloud.frames.length).toBeGreaterThan(0);
    const first = cloud.frames[0] ?? "";
    expect(first).toContain("Pay the electricity bill");
    expect(first).toContain("Northfield Bank - Pay a bill");
    expect(first).toContain("[REDACTED:email]");
    expect(first).toContain("[REDACTED:card]");
    expect(first).not.toContain("jordan.morales");
    expect(first).not.toContain("4242 4242");

    // A different screen is judged again, and drifting gets Buddy's nudge.
    cloud.reading = "off-task";
    cloud.screen = [
      "StreamTube - Trending videos",
      "Top 10 funniest cat fails",
      "Subscribe  Like  Share",
    ];
    // It says what it noticed and asks nothing: there is no conversation here.
    await expect(page.getByText(DRIFT_LINE)).toBeVisible({ timeout: 45_000 });
    await expect(page.getByText("Looks like you've drifted. Still on it?")).toHaveCount(0);
    expect((await shownNotifications(page)).map((shown) => shown.title)).toContain(DRIFT_LINE);
    expect(cloud.frames.at(-1)).toContain("StreamTube");

    // The end: Buddy doesn't ask what got in the way. It encourages and
    // offers the next step.
    await page.getByRole("button", { name: "End" }).click();
    await expect(page.getByText(/Did you actually finish/)).toBeVisible();
    await page.getByRole("button", { name: "No" }).click();
    await expect(page.getByRole("button", { name: /^Continue/ })).toBeVisible();
    // One of Buddy's written lines, not a generated reply.
    await expect(
      page.getByText(/isn't finished yet|Not done yet, and that's okay|This one's still open/),
    ).toBeVisible();
    await expect(page.getByRole("textbox", { name: "What got in the way" })).toHaveCount(0);
    await expect(page.getByText("What got in the way?")).toHaveCount(0);
    await page.getByRole("button", { name: "End", exact: true }).click();
    await expect(page.getByRole("button", { name: "Done" })).toBeVisible();
    expect(await finishedSession(await signedInUid(page))).toMatchObject({
      outcome: "not-completed",
      verdict: "not-done",
    });

    // Nothing but text ever went to the cloud model, and the judge got no plan.
    expectTextOnly(cloud.all);
    expect(judge.requests).toHaveLength(1);
    expect(judge.requests[0]).toContain("<plan></plan>");
    // No on-device model was asked anything: there is none in this browser.
    expect(
      await page.evaluate(() => "LanguageModel" in window && window.LanguageModel),
    ).toBeFalsy();
  });

  test("the free AI limit mid-session: sharing stops, a kind explanation, Interrupted", async ({
    page,
    cloud,
    judge,
  }) => {
    cloud.failsWith = 429;
    await enter(page);
    await startSession(page, { goal: "Pay the electricity bill", mode: "Focused" });
    await page.getByRole("button", { name: "Share screen" }).click();

    // The first reading is refused. Buddy stops at once and says why.
    const dialog = page.getByRole("alertdialog", { name: "Buddy has to stop for now" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("reached the free limit of the AI that checks your screen");
    await expect(dialog).toContainText("Nothing is wrong with your work.");
    await expect(dialog).toContainText("won't count for or against you");
    // This browser has no Gemini Nano, so it is told a device with it has no limit.
    await expect(dialog).toContainText("without this limit");

    // Screen sharing really stopped, and nothing more was asked of the cloud.
    expect(await page.evaluate(() => window.__dakoroTest?.sharing())).toBe(false);
    expect(cloud.frames).toHaveLength(1);
    expect(judge.requests).toHaveLength(0);
    // No nudge: the person did nothing wrong.
    await expect(page.getByText(DRIFT_LINE)).toHaveCount(0);

    // Recorded as Interrupted, the neutral outcome.
    expect(await finishedSession(await signedInUid(page))).toMatchObject({
      outcome: "interrupted",
    });

    // Stay here shows the closed session behind it, with a line that fits.
    await dialog.getByRole("button", { name: "Stay here" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText(/a technical issue on my side, not your work/)).toBeVisible();
    await page.getByRole("button", { name: "Back to dashboard" }).click();
    await expect(page).toHaveURL(/\/app\/dashboard$/);
  });

  test("the free AI limit mid-session: Back to dashboard leaves from the explanation", async ({
    page,
    cloud,
  }) => {
    cloud.failsWith = 429;
    await enter(page);
    await startSession(page, { goal: "Pay the electricity bill" });
    await page.getByRole("button", { name: "Share screen" }).click();
    const dialog = page.getByRole("alertdialog", { name: "Buddy has to stop for now" });
    await dialog.getByRole("button", { name: "Back to dashboard" }).click();
    await expect(page).toHaveURL(/\/app\/dashboard$/);
    await expect(page.getByRole("heading", { name: "What are we getting done?" })).toBeVisible();
  });

  test("an ordinary failure is not the limit: Buddy keeps watching, quietly", async ({
    page,
    cloud,
  }) => {
    cloud.failsWith = 503;
    await enter(page);
    await startSession(page, { goal: "Pay the electricity bill", mode: "Focused" });
    await page.getByRole("button", { name: "Share screen" }).click();
    await expect(page.getByRole("button", { name: "Open Buddy window" })).toBeVisible();

    await expect.poll(() => cloud.frames.length).toBeGreaterThan(0);
    // Several refused reads later: the session goes on, with no end, no
    // dialog and no nudge. (How long Buddy waits between tries is covered by
    // the reader's unit tests; this build's developer settings shorten it.)
    await page.waitForTimeout(8_000);
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(page.getByText(DRIFT_LINE)).toHaveCount(0);
    expect(await page.evaluate(() => window.__dakoroTest?.sharing())).toBe(true);
    await expect(page.getByRole("button", { name: "End" })).toBeVisible();
  });

  test("the free AI limit at the judge: an explanation, then Did you finish, and Yes completes", async ({
    page,
    judge,
  }) => {
    judge.failsWith = 429;
    await enter(page);
    await startSession(page, { goal: "Pay the electricity bill" });
    await page.getByRole("button", { name: "Share screen" }).click();
    await expect(page.getByRole("button", { name: "Open Buddy window" })).toBeVisible();
    await page.getByRole("button", { name: "End" }).click();

    // No Gemini Nano here to stand in, so Buddy says why it is asking.
    const dialog = page.getByRole("alertdialog", { name: "Buddy couldn't check this one" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Nothing is wrong with your work.");
    await expect(dialog).toContainText("Buddy will ask you how it went");
    await dialog.getByRole("button", { name: "Okay" }).click();
    await expect(dialog).toHaveCount(0);

    // The session is not punished: the person's own answer is the outcome.
    await expect(page.getByText(/Did you finish\?/)).toBeVisible();
    await page.getByRole("button", { name: "Yes" }).click();
    await expect(page.getByRole("img", { name: "Completed" })).toBeVisible();
    expect(await finishedSession(await signedInUid(page))).toMatchObject({ outcome: "completed" });
  });

  test("the free AI limit for key names: a quiet line, a guess, and the session still starts", async ({
    page,
    cloud,
  }) => {
    cloud.keyNamesFailWith = 429;
    await enter(page);
    await page
      .getByRole("textbox", { name: "What are you trying to get done?" })
      .fill("Pay the electricity bill");
    await expect(page.getByText(/Buddy's AI is at its free limit for now/)).toBeVisible();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(page.locator(".watch__names").first()).not.toBeEmpty();
    await page.locator(".composer").getByRole("button", { name: "Start session" }).click();
    await expect(page.getByRole("button", { name: "Share screen" })).toBeVisible();
  });
});

test.describe("@session the judge on a device with Gemini Nano", () => {
  test.use({
    device: { nanoJudge: { verdict: "done", summary: "Paid the bill on the bank's site." } },
  });

  test("falls back to Nano on the device when the cloud call fails", async ({ page, judge }) => {
    judge.fails = true;
    const uid = await enterAsGuest(page);
    await startSession(page, { goal: "Pay the electricity bill" });
    await page.getByRole("button", { name: "Skip" }).click();
    await page.getByRole("button", { name: "Share screen" }).click();
    await expect(page.getByRole("button", { name: "Open Buddy window" })).toBeVisible();
    await page.getByRole("button", { name: "End" }).click();

    // No "Did you finish?": Nano's verdict stood in for the cloud's.
    await expect(page.getByRole("img", { name: "Completed" })).toBeVisible();
    expect(judge.requests).toHaveLength(1);
    const prompts = await page.evaluate(() => window.__dakoroTest?.prompts() ?? []);
    expect(prompts.some((prompt) => prompt.includes("You review one focus session"))).toBe(true);
    expect(await finishedSession(uid)).toMatchObject({
      outcome: "completed",
      verdict: "done",
      summary: "Paid the bill on the bank's site.",
    });
  });
});
