import { enterAsGuest, expect, test } from "./support/app";

/**
 * The error pages: an unknown URL is a designed 404, not a blank screen,
 * and it always has a way home. The public page goes back to the landing
 * page; a signed-in visitor keeps the shell and goes to the dashboard.
 */
test.describe("@errors the error pages", () => {
  test("an unknown URL shows the 404 page and a way home", async ({ page }) => {
    await page.goto("/this-page-does-not-exist");

    await expect(page.getByRole("heading", { name: "This page isn't here" })).toBeVisible();
    await expect(page.getByText("The link may be old, or the page may have moved.")).toBeVisible();

    await page.getByRole("link", { name: "Go home" }).click();
    await expect(page).toHaveURL("/");
    await expect(page.getByRole("heading", { name: "Your quiet work buddy." })).toBeVisible();
  });

  test("a signed-in visitor keeps the app around an unknown URL", async ({ page }) => {
    await enterAsGuest(page);
    await page.goto("/app/this-page-does-not-exist");

    await expect(page.getByRole("heading", { name: "This page isn't here" })).toBeVisible();
    await page.getByRole("link", { name: "Back to dashboard" }).click();
    await expect(page).toHaveURL(/\/app\/dashboard$/);
    await expect(page.getByRole("heading", { name: "What are we getting done?" })).toBeVisible();
  });
});
