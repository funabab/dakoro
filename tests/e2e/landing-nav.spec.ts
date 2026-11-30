import { devices, expect, test } from "@playwright/test";

test("@landing the paper menu traps focus, locks scroll, and restores focus on close or Escape", async ({
  page,
}) => {
  await page.goto("/");
  const trigger = page.getByRole("button", { name: "Open menu" });
  const dialog = page.getByRole("dialog", { name: "Menu", exact: true });
  const close = dialog.getByRole("button", { name: "Close menu" });
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveAttribute("id", "dakoro-site-menu");
  await expect(close).toBeFocused();
  await expect(page.locator("html")).toHaveCSS("overflow", "hidden");
  await expect(page.locator("html")).toHaveClass(/lenis-stopped/);
  for (const key of ["Shift+Tab", "Tab", "Tab", "Tab", "Tab", "Tab", "Tab", "Tab", "Tab"]) {
    await page.keyboard.press(key);
    await expect
      .poll(() => dialog.evaluate((node) => node.contains(document.activeElement)))
      .toBe(true);
  }

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("html")).not.toHaveCSS("overflow", "hidden");
  await expect(page.locator("html")).not.toHaveClass(/lenis-stopped/);

  await trigger.click();
  await close.click();
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test("@landing follows the system scheme and clears the old toggle's choice", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.addInitScript(() => {
    localStorage.setItem("heroui-theme", "dark");
  });
  await page.goto("/");

  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-theme", "light");
  expect(await page.evaluate(() => localStorage.getItem("heroui-theme"))).toBeNull();

  await page.emulateMedia({ colorScheme: "dark" });
  await expect(html).toHaveAttribute("data-theme", "dark");
});

test("@landing a section link closes the menu, scrolls, and focuses its destination", async ({
  page,
}) => {
  await page.goto("/");
  const trigger = page.getByRole("button", { name: "Open menu" });
  const dialog = page.getByRole("dialog", { name: "Menu", exact: true });

  await trigger.click();
  await dialog.getByRole("link", { name: "Privacy" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/#privacy$/);
  await expect(page.locator("#privacy")).toBeFocused();
  await expect(page.locator("#privacy")).toBeInViewport();

  await page.evaluate(() => window.scrollBy(0, 30));
  await page.evaluate(() => window.scrollBy(0, -65));
  await expect(page.locator(".l-nav")).toHaveAttribute("data-hidden", "false");
  await trigger.click();
  await expect(dialog.getByRole("link", { name: "Privacy" })).toHaveAttribute(
    "aria-current",
    "location",
  );
});

test("@landing reduced motion disables the wipe, staged reveals, and magnetic pull", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const trigger = page.getByRole("button", { name: "Open menu" });
  await trigger.hover({ position: { x: 8, y: 9 } });
  await expect(trigger.locator(".nav-toggle-face")).toHaveCSS("translate", "none");
  await trigger.click();
  await expect(page.locator(".nav-menu-overlay")).toHaveCSS("clip-path", "none");
  await expect(page.locator(".nav-menu-links li").first()).toHaveCSS("animation-name", "none");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Menu", exact: true })).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test.describe("phone navigation", () => {
  test.use({
    deviceScaleFactor: 1,
    hasTouch: true,
    isMobile: true,
    userAgent: devices["Pixel 7"].userAgent,
    viewport: { width: 390, height: 844 },
  });

  test("@landing keeps the phone CTA and close control within the menu", async ({ page }) => {
    await page.goto("/");
    await expect(
      page.getByRole("banner").getByRole("button", { name: "Get the link" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Open menu" }).tap();
    const menu = page.getByRole("dialog", { name: "Menu", exact: true });
    await expect(menu.getByRole("button", { name: "Close menu" })).toBeInViewport();
    await expect(menu.getByRole("button", { name: /switch to (light|dark) mode/i })).toHaveCount(0);
    await menu.getByRole("button", { name: "Get the link" }).tap();
    const copy = page.getByRole("dialog", { name: "Get the link" }).getByRole("button", {
      name: "Copy link",
    });
    await expect(copy).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(copy).toHaveCount(0);
    await expect(menu).toBeVisible();
  });
});

test("@landing the legal-page menu links to the landing page sections", async ({ page }) => {
  await page.goto("/terms");
  await page.getByRole("button", { name: "Open menu" }).click();
  const dialog = page.getByRole("dialog", { name: "Menu", exact: true });
  await dialog.getByRole("link", { name: "FAQ" }).click();
  await expect(page).toHaveURL(/\/#faq$/);
  await expect(page.locator("#faq")).toBeInViewport();
  await expect(dialog).toHaveCount(0);
});
