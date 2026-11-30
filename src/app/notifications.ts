/**
 * PRD 9.3: the dashboard's notification notice, and the browser's answer.
 *
 * `denied` is kept apart from `off`: once the user blocks notifications, the
 * browser never prompts again, so the notice must show how to allow them
 * instead of a button that would do nothing.
 */
export type NotificationChoice = "granted" | "off" | "denied";

/** Notifications only reach the user when the browser permission is granted. */
export function notificationChoice(): NotificationChoice {
  if (typeof Notification === "undefined") return "off";
  if (Notification.permission === "granted") return "granted";
  if (Notification.permission === "denied") return "denied";
  return "off";
}

/** Whether this browser has a Notifications API at all (the notice is optional). */
export function notificationsSupported(): boolean {
  return typeof Notification !== "undefined";
}

/** The page asks at most once, whatever the account record says. */
let askedThisPage = false;

/**
 * PRD 9.3: the first dashboard visit asks for notification permission on its
 * own, once. A browser that has already answered needs no ask. That the
 * account has been asked is an account setting (`notificationsAsked`, PRD
 * 9.15), so a dismissed prompt is remembered wherever the user signs in and
 * later visits only show the notice and its button.
 */
export async function askOnFirstDashboardVisit(account: {
  /** The account has already been asked. */
  asked: boolean;
  /** Records that it has now been asked. */
  remember: () => Promise<unknown>;
}): Promise<NotificationChoice> {
  if (!notificationsSupported() || Notification.permission !== "default") {
    return notificationChoice();
  }
  if (account.asked || askedThisPage) return notificationChoice();
  askedThisPage = true;
  // A failed save only means the next visit may ask once more.
  void account.remember().catch(() => undefined);
  return askForNotifications();
}

/**
 * Asks for the Notifications permission from a click. A denied or dismissed
 * prompt is not granted: PRD 9.3 says the app stays fully usable without it, so
 * the answer never blocks anything. A denied browser stays denied.
 */
export async function askForNotifications(): Promise<NotificationChoice> {
  if (!notificationsSupported()) return "off";
  try {
    const answer = await Notification.requestPermission();
    if (answer === "granted") return "granted";
    if (answer === "denied") return "denied";
    return "off";
  } catch {
    return "off";
  }
}
