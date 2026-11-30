import { NUDGE_LINES, QUESTION_LINES } from "~/features/session/machine/messages";
import type { SessionNotification } from "~/features/session/machine/types";

/**
 * The open tab's notifications (PRD 9.6, 9.7, TECH-STACK 7). No service worker
 * and no server: while the tab lives, `new Notification()` reaches the user
 * even when the tab is hidden. If the tab is gone, the heartbeat and the stale
 * record are the fallback.
 *
 * Notifications are optional (owner decision): a denied or missing permission
 * quietly turns them off, never blocks a session, and never prompts by itself.
 * The dashboard asks from its own button, then shows how to turn them back on.
 *
 * Chrome throttles chained timers in hidden tabs, so the adapter sends only
 * when the machine says a nudge, time-up or reminder happened; it does not run
 * its own clock.
 */

export type NotificationPermissionState = "unsupported" | "default" | "granted" | "denied";

export interface NotificationOptionsLike {
  body?: string;
  tag?: string;
  requireInteraction?: boolean;
  silent?: boolean;
}

export interface NotificationLike {
  close(): void;
  onclick: (() => void) | null;
}

export interface NotificationConstructorLike {
  new (title: string, options?: NotificationOptionsLike): NotificationLike;
  readonly permission: NotificationPermissionState;
  requestPermission?(): Promise<NotificationPermissionState>;
}

export interface NotificationsEnvironment {
  /** The `Notification` global, or a fake in tests. */
  Notification?: NotificationConstructorLike;
  /** Brings the session tab forward on click. Defaults to `window.focus()`. */
  focus?: () => void;
  /** Turns off the OS sound without losing the notification (settings). */
  silent?: boolean;
}

export interface SessionNotifications {
  send(notification: SessionNotification): void;
  /** Close the notification for this kind, when its nudge or reminder clears. */
  close(kind: SessionNotification["kind"]): void;
  permission(): NotificationPermissionState;
  /**
   * Ask from a click, never automatically. A denied answer is sticky; the
   * dashboard explains how to turn notifications back on.
   */
  requestPermission(): Promise<NotificationPermissionState>;
  /** Close every notification the adapter still owns. */
  closeAll(): void;
}

interface NotificationCopy {
  title: string;
  body: string;
  tag: string;
}

const TAGS: Record<SessionNotification["kind"], string> = {
  nudge: "dakoro-nudge",
  "time-up": "dakoro-time-up",
  "end-prompt-reminder": "dakoro-end-prompt",
};

export function notificationTag(kind: SessionNotification["kind"]): string {
  return TAGS[kind];
}

export function notificationCopy(notification: SessionNotification): NotificationCopy {
  switch (notification.kind) {
    case "nudge":
      return {
        title: notification.line ?? NUDGE_LINES[notification.nudge],
        body: "Buddy is still watching your session.",
        tag: notificationTag(notification.kind),
      };
    case "time-up":
      return {
        title: "Time's up, how did it go?",
        body: "Tell Buddy how the session went.",
        tag: notificationTag(notification.kind),
      };
    case "end-prompt-reminder":
      return {
        title: "Buddy is waiting for your answer.",
        body: QUESTION_LINES[notification.question],
        tag: notificationTag(notification.kind),
      };
  }
}

function notificationFrom(
  environment: NotificationsEnvironment,
): NotificationConstructorLike | undefined {
  if (environment.Notification) return environment.Notification;
  const candidate = (globalThis as { Notification?: unknown }).Notification;
  return typeof candidate === "function" ? (candidate as NotificationConstructorLike) : undefined;
}

export function createSessionNotifications(
  environment: NotificationsEnvironment = {},
): SessionNotifications {
  const Notification = notificationFrom(environment);
  const focus = environment.focus ?? (() => globalThis.window?.focus());
  const handles = new Map<string, NotificationLike>();

  function permission(): NotificationPermissionState {
    if (!Notification) return "unsupported";
    try {
      return Notification.permission;
    } catch {
      return "unsupported";
    }
  }

  function closeTag(tag: string): void {
    const handle = handles.get(tag);
    if (!handle) return;
    handles.delete(tag);
    try {
      handle.close();
    } catch {
      // Already dismissed by the user or the OS.
    }
  }

  return {
    send(notification) {
      if (permission() !== "granted" || !Notification) return;
      const copy = notificationCopy(notification);
      closeTag(copy.tag);
      try {
        const handle = new Notification(copy.title, {
          body: copy.body,
          tag: copy.tag,
          // Nudges and reminders must survive until seen; Chrome honours this
          // on desktop and ignores it on Android (TECH-STACK 7).
          requireInteraction: true,
          silent: environment.silent ?? false,
        });
        handle.onclick = () => {
          closeTag(copy.tag);
          try {
            focus();
          } catch {
            // The tab may already be gone.
          }
        };
        handles.set(copy.tag, handle);
      } catch {
        // Notification constructors can throw on an insecure page or a
        // permissions policy. Notifications stay optional.
      }
    },
    permission,
    close(kind) {
      closeTag(notificationTag(kind));
    },
    async requestPermission() {
      const current = permission();
      if (current !== "default" || !Notification?.requestPermission) return current;
      try {
        return await Notification.requestPermission();
      } catch {
        return permission();
      }
    },
    closeAll() {
      for (const tag of [...handles.keys()]) closeTag(tag);
    },
  };
}
