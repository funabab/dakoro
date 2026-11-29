import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { askForNotifications, askOnFirstDashboardVisit, notificationChoice } from "./notifications";

/** Stubs the Notifications API with a permission and a prompt answer. */
function browser(permission: NotificationPermission, answer: NotificationPermission = permission) {
  const requestPermission = vi.fn(async () => answer);
  vi.stubGlobal("Notification", { permission, requestPermission });
  return requestPermission;
}

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the dashboard's notification state", () => {
  it.each([
    ["granted", "granted"],
    ["denied", "denied"],
    ["default", "off"],
  ] as const)("reads %s as %s", (permission, choice) => {
    browser(permission);
    expect(notificationChoice()).toBe(choice);
  });

  it("has nothing to turn on in a browser without the API", () => {
    vi.stubGlobal("Notification", undefined);
    expect(notificationChoice()).toBe("off");
  });

  it("keeps denied apart when the browser answers a request", async () => {
    const requestPermission = browser("default", "denied");
    expect(await askForNotifications()).toBe("denied");
    expect(requestPermission).toHaveBeenCalledTimes(1);
  });

  it("reports granted when the user allows notifications", async () => {
    browser("default", "granted");
    expect(await askForNotifications()).toBe("granted");
  });

  it("treats a dismissed prompt as off", async () => {
    browser("default", "default");
    expect(await askForNotifications()).toBe("off");
  });

  it("stays usable when the prompt throws", async () => {
    vi.stubGlobal("Notification", {
      permission: "default",
      requestPermission: vi.fn(async () => {
        throw new Error("blocked");
      }),
    });
    expect(await askForNotifications()).toBe("off");
  });

  it("asks on the first dashboard visit, then only shows the notice", async () => {
    const requestPermission = browser("default", "granted");
    expect(await askOnFirstDashboardVisit()).toBe("granted");
    expect(requestPermission).toHaveBeenCalledTimes(1);
    // A dismissed prompt leaves the permission at default; it must not ask
    // again on the next visit.
    expect(await askOnFirstDashboardVisit()).toBe("off");
    expect(requestPermission).toHaveBeenCalledTimes(1);
  });

  it("does not ask when the browser has already answered", async () => {
    const granted = browser("granted");
    expect(await askOnFirstDashboardVisit()).toBe("granted");
    expect(granted).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
    const denied = browser("denied");
    expect(await askOnFirstDashboardVisit()).toBe("denied");
    expect(denied).not.toHaveBeenCalled();
  });

  it("does not ask a browser without the API", async () => {
    vi.stubGlobal("Notification", undefined);
    expect(await askOnFirstDashboardVisit()).toBe("off");
  });
});
