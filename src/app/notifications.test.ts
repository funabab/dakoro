import { afterEach, describe, expect, it, vi } from "vitest";
import { askForNotifications, notificationChoice } from "./notifications";

/** Stubs the Notifications API with a permission and a prompt answer. */
function browser(permission: NotificationPermission, answer: NotificationPermission = permission) {
  const requestPermission = vi.fn(async () => answer);
  vi.stubGlobal("Notification", { permission, requestPermission });
  return requestPermission;
}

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
});
