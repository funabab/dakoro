import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The module remembers that this page has asked, so each test loads its own
// copy: every test is a new page load.
type Notifications = typeof import("./notifications");
let askForNotifications: Notifications["askForNotifications"];
let askOnFirstDashboardVisit: Notifications["askOnFirstDashboardVisit"];
let notificationChoice: Notifications["notificationChoice"];

/** Stubs the Notifications API with a permission and a prompt answer. */
function browser(permission: NotificationPermission, answer: NotificationPermission = permission) {
  const requestPermission = vi.fn(async () => answer);
  vi.stubGlobal("Notification", { permission, requestPermission });
  return requestPermission;
}

beforeEach(async () => {
  vi.resetModules();
  ({ askForNotifications, askOnFirstDashboardVisit, notificationChoice } = await import(
    "./notifications"
  ));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("an answer that arrives late (Safari)", () => {
  it("reads the browser's permission when the request answers default", async () => {
    // The call answers "default" although the permission is already granted.
    const stub = { permission: "granted", requestPermission: vi.fn(async () => "default") };
    vi.stubGlobal("Notification", stub);
    await expect(askForNotifications()).resolves.toBe("granted");
  });

  it("tells the screen when the permission changes while the page is open", async () => {
    vi.useFakeTimers();
    try {
      const { watchNotificationChoice } = await import("./notifications");
      const stub = { permission: "default" as NotificationPermission };
      vi.stubGlobal("Notification", stub);
      const onChange = vi.fn();
      const stop = watchNotificationChoice(onChange);

      vi.advanceTimersByTime(1000);
      expect(onChange).not.toHaveBeenCalled();

      stub.permission = "granted";
      vi.advanceTimersByTime(1000);
      expect(onChange).toHaveBeenCalledExactlyOnceWith("granted");

      stop();
      stub.permission = "denied";
      vi.advanceTimersByTime(1000);
      expect(onChange).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });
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

  it("asks on the first dashboard visit and records it on the account", async () => {
    const requestPermission = browser("default", "granted");
    const remember = vi.fn(async () => undefined);
    expect(await askOnFirstDashboardVisit({ asked: false, remember })).toBe("granted");
    expect(requestPermission).toHaveBeenCalledTimes(1);
    expect(remember).toHaveBeenCalledTimes(1);
  });

  it("never asks an account that was already asked, here or on another device", async () => {
    // A dismissed prompt leaves the permission at default; the account
    // remembers it, so the visit only shows the notice.
    const requestPermission = browser("default", "granted");
    const remember = vi.fn(async () => undefined);
    expect(await askOnFirstDashboardVisit({ asked: true, remember })).toBe("off");
    expect(requestPermission).not.toHaveBeenCalled();
    expect(remember).not.toHaveBeenCalled();
  });

  it("asks once per page even if the account save is slow", async () => {
    const requestPermission = browser("default", "default");
    const remember = vi.fn(async () => undefined);
    expect(await askOnFirstDashboardVisit({ asked: false, remember })).toBe("off");
    expect(await askOnFirstDashboardVisit({ asked: false, remember })).toBe("off");
    expect(requestPermission).toHaveBeenCalledTimes(1);
  });

  it("does not ask when the browser has already answered", async () => {
    const remember = vi.fn(async () => undefined);
    const granted = browser("granted");
    expect(await askOnFirstDashboardVisit({ asked: false, remember })).toBe("granted");
    expect(granted).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
    const denied = browser("denied");
    expect(await askOnFirstDashboardVisit({ asked: false, remember })).toBe("denied");
    expect(denied).not.toHaveBeenCalled();
    expect(remember).not.toHaveBeenCalled();
  });

  it("does not ask a browser without the API", async () => {
    vi.stubGlobal("Notification", undefined);
    const remember = vi.fn(async () => undefined);
    expect(await askOnFirstDashboardVisit({ asked: false, remember })).toBe("off");
  });
});
