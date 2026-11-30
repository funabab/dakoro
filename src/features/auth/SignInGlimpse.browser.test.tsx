import { describe, expect, it } from "vitest";
import { DESKTOP, mount, one, PHONE, scrollsSideways } from "#test/layout";
import { SignInGlimpse } from "./SignInGlimpse";

describe("the sign-in layout", () => {
  it("centers the form and hides the illustration on phones", async () => {
    await mount(<SignInGlimpse status={{ kind: "idle" }} />, PHONE);

    const main = one(".sig__main");
    const center = main.offsetTop + main.offsetHeight / 2;
    expect(Math.abs(center - PHONE.height / 2)).toBeLessThanOrEqual(1);
    expect(getComputedStyle(one(".sig__stage")).display).toBe("none");
    expect(scrollsSideways()).toBe(false);
  });

  it("lets a short phone scroll to the legal links when sign-in shows an error", async () => {
    const screen = await mount(
      <SignInGlimpse status={{ kind: "error", reason: "popup-blocked" }} />,
      { width: 320, height: 400 },
    );

    expect(one(".sig__main").offsetTop).toBeGreaterThanOrEqual(one(".sig__bar").offsetHeight);
    const privacy = screen.getByRole("link", { name: "Privacy notice" });
    await expect.element(privacy).toBeVisible();
    privacy.element().scrollIntoView();
    await expect.element(privacy).toBeInViewport();
    expect(scrollsSideways()).toBe(false);
  });

  it("keeps the illustration beside the sign-in form on desktop", async () => {
    await mount(<SignInGlimpse status={{ kind: "idle" }} />, DESKTOP);

    expect(one(".sig__stage").offsetLeft).toBeGreaterThan(one(".sig__main").offsetLeft);
    expect(one(".sig__stage").offsetWidth).toBeGreaterThan(0);
  });
});
