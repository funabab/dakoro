import { describe, expect, it, vi } from "vitest";
import {
  createSessionNotifications,
  type NotificationConstructorLike,
  type NotificationLike,
  type NotificationOptionsLike,
  type NotificationPermissionState,
  notificationCopy,
} from "./notifications";

class FakeNotification implements NotificationLike {
  static permission: NotificationPermissionState = "granted";
  static instances: FakeNotification[] = [];
  static requestPermission = vi.fn(async () => {
    FakeNotification.permission = "granted";
    return "granted" as NotificationPermissionState;
  });

  onclick: (() => void) | null = null;
  closed = false;
  constructor(
    readonly title: string,
    readonly options: NotificationOptionsLike = {},
  ) {
    FakeNotification.instances.push(this);
  }

  close(): void {
    this.closed = true;
  }
}

function reset(permission: NotificationPermissionState = "granted"): void {
  FakeNotification.permission = permission;
  FakeNotification.instances = [];
  FakeNotification.requestPermission = vi.fn(async () => {
    FakeNotification.permission = "granted";
    return "granted" as NotificationPermissionState;
  });
}

const ctor = FakeNotification as unknown as NotificationConstructorLike;

describe("session notifications", () => {
  it("sends each notification once and brings the tab forward on click", () => {
    reset();
    const focus = vi.fn();
    const notifications = createSessionNotifications({ Notification: ctor, focus });

    notifications.send({ kind: "nudge", nudge: "off-task" });
    const sent = FakeNotification.instances[0];
    expect(sent?.title).toBe("Looks like you've drifted. Still on it?");
    expect(sent?.options).toMatchObject({
      tag: "dakoro-nudge",
      requireInteraction: true,
      silent: false,
    });

    sent?.onclick?.();
    expect(focus).toHaveBeenCalledTimes(1);
    expect(sent?.closed).toBe(true);
  });

  it("replaces a notification with the same tag instead of piling up", () => {
    reset();
    const notifications = createSessionNotifications({ Notification: ctor });
    notifications.send({ kind: "nudge", nudge: "idle" });
    notifications.send({ kind: "nudge", nudge: "idle" });

    expect(FakeNotification.instances).toHaveLength(2);
    expect(FakeNotification.instances[0]?.closed).toBe(true);
    expect(FakeNotification.instances[1]?.closed).toBe(false);
  });

  it("maps the time-up and end-prompt reminders to Buddy's words", () => {
    reset();
    const notifications = createSessionNotifications({ Notification: ctor });
    notifications.send({ kind: "time-up" });
    notifications.send({ kind: "end-prompt-reminder", question: "what-got-in-the-way" });
    notifications.send({ kind: "end-prompt-reminder", question: "did-finish" });

    expect(FakeNotification.instances.map((sent) => [sent.title, sent.options.body])).toEqual([
      ["Time's up, how did it go?", "Tell Buddy how the session went."],
      ["Buddy is waiting for your answer.", "What got in the way?"],
      // The reminder tag replaces the earlier question with the newer one.
      ["Buddy is waiting for your answer.", "Did you finish?"],
    ]);
    expect(FakeNotification.instances[0]?.closed).toBe(false);
    expect(FakeNotification.instances[1]?.closed).toBe(true);
  });

  it("stays quiet without permission and asks only from a click", async () => {
    reset("default");
    const notifications = createSessionNotifications({ Notification: ctor });

    notifications.send({ kind: "time-up" });
    expect(FakeNotification.instances).toHaveLength(0);
    expect(notifications.permission()).toBe("default");

    await expect(notifications.requestPermission()).resolves.toBe("granted");
    expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1);
    notifications.send({ kind: "time-up" });
    expect(FakeNotification.instances).toHaveLength(1);
  });

  it("never prompts again after a denial and works without the API", async () => {
    reset("denied");
    const denied = createSessionNotifications({ Notification: ctor });
    await expect(denied.requestPermission()).resolves.toBe("denied");
    expect(FakeNotification.requestPermission).not.toHaveBeenCalled();
    denied.send({ kind: "nudge", nudge: "idle" });
    expect(FakeNotification.instances).toHaveLength(0);

    const unsupported = createSessionNotifications({
      Notification: undefined,
    });
    expect(unsupported.permission()).toBe("unsupported");
    await expect(unsupported.requestPermission()).resolves.toBe("unsupported");
    expect(() => unsupported.send({ kind: "time-up" })).not.toThrow();
  });

  it("closes every notification it owns", () => {
    reset();
    const notifications = createSessionNotifications({ Notification: ctor });
    notifications.send({ kind: "nudge", nudge: "idle" });
    notifications.send({ kind: "time-up" });

    notifications.closeAll();
    expect(FakeNotification.instances.every((sent) => sent.closed)).toBe(true);
  });

  it("closes the notification for one kind when its nudge clears", () => {
    reset();
    const notifications = createSessionNotifications({ Notification: ctor });
    notifications.send({ kind: "nudge", nudge: "idle" });
    notifications.send({ kind: "time-up" });

    notifications.close("nudge");
    expect(FakeNotification.instances[0]?.closed).toBe(true);
    expect(FakeNotification.instances[1]?.closed).toBe(false);

    notifications.close("time-up");
    expect(FakeNotification.instances[1]?.closed).toBe(true);
  });

  it("keeps every copy short and question-specific", () => {
    expect(notificationCopy({ kind: "nudge", nudge: "idle" }).title).toBe("Still there?");
    expect(notificationCopy({ kind: "end-prompt-reminder", question: "extend-or-end" }).body).toBe(
      "Want to extend, or end here?",
    );
  });
});

describe("a nudge with its own words", () => {
  it("uses them as the title, for a device where Buddy does not ask", () => {
    const line = "I noticed you've drifted. Come back to it when you're ready, or end here.";
    expect(notificationCopy({ kind: "nudge", nudge: "off-task", line }).title).toBe(line);
    expect(notificationCopy({ kind: "nudge", nudge: "off-task" }).title).toBe(
      "Looks like you've drifted. Still on it?",
    );
  });
});
