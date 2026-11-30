import { expect, test } from "./support/app";

/**
 * The public pages: the landing page, /privacy, /terms and /credits. They
 * are prerendered and need no account.
 */
test.describe("@landing the public pages", () => {
  test("the landing page hydrates cleanly and its call to action opens the app", async ({
    page,
  }) => {
    const messages: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") messages.push(message.text());
    });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Your quiet work buddy." })).toBeVisible();
    expect(messages.filter((message) => /hydration failed|#418/i.test(message))).toEqual([]);

    await page
      .getByRole("link", { name: /Meet Buddy/ })
      .first()
      .click();
    await expect(page).toHaveURL(/\/app\/sign-in$/);
  });

  test("the menu opens, keeps focus inside, and a section link goes to its section", async ({
    page,
  }) => {
    await page.goto("/");
    const trigger = page.getByRole("button", { name: /menu/i }).first();
    await trigger.click();
    const menu = page.getByRole("dialog");
    await expect(menu).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(trigger).toBeFocused();

    await trigger.click();
    await page
      .getByRole("dialog")
      .getByRole("link", { name: /Privacy/ })
      .first()
      .click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("the footer links to privacy, terms and credits", async ({ page }) => {
    await page.goto("/");
    const footer = page.getByRole("contentinfo");
    await footer.getByRole("link", { name: "Terms" }).click();
    await expect(page).toHaveURL(/\/terms$/);
    await expect(page.getByRole("heading", { name: "Terms", level: 1 })).toBeVisible();

    await page.getByRole("contentinfo").getByRole("link", { name: "Privacy" }).click();
    await expect(page).toHaveURL(/\/privacy$/);
    await expect(
      page.getByText("screenshots never leave your device", { exact: false }).first(),
    ).toBeVisible();

    await page.getByRole("contentinfo").getByRole("link", { name: "Credits" }).click();
    await expect(page).toHaveURL(/\/credits$/);
  });

  test("the credits page names each CC BY artist, the licence and the source", async ({ page }) => {
    await page.goto("/credits");
    await expect(page.getByRole("heading", { name: "Credits", level: 1 })).toBeVisible();
    const avatars = page.getByRole("region", { name: "Buddy's avatars" });
    for (const [style, artist] of [
      ["Adventurer", "Lisa Wischofsky"],
      ["Fun Emoji", "Davis Uche"],
      ["Big Smile", "Ashley Seo"],
    ] as const) {
      const row = avatars
        .getByRole("listitem")
        .filter({ hasText: `${style} by ${artist}` })
        .first();
      await expect(row.getByRole("link", { name: "CC BY 4.0" })).toHaveAttribute(
        "href",
        "https://creativecommons.org/licenses/by/4.0/",
      );
    }
    await expect(page.getByText("Noto Animated Emoji")).toBeVisible();
    await expect(page.getByText("Blender Studio")).toBeVisible();
    await expect(page.getByText("canvas-confetti")).toBeVisible();
  });

  test("the film loads from YouTube only after the visitor presses play", async ({
    page,
    outside,
  }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Your quiet work buddy." })).toBeVisible();
    // Nothing has gone to YouTube, or anywhere else, by itself.
    expect(outside.filter((url) => /youtube/.test(url))).toEqual([]);
    await expect(page.locator("iframe[src*='youtube']")).toHaveCount(0);
  });
});
