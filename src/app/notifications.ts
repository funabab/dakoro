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

/** A dismissed prompt would otherwise ask again on every visit. */
const ASKED_KEY = "dakoro.notifications-asked";
let askedThisPage = false;

/**
 * PRD 9.3: the first dashboard visit asks for notification permission on its
 * own, once. A browser that has already answered needs no ask, and a dismissed
 * prompt is remembered here so the next visit only shows the notice and its
 * button. Development and tests get a clean slate from their own storage.
 */
export async function askOnFirstDashboardVisit(): Promise<NotificationChoice> {
  if (!notificationsSupported() || Notification.permission !== "default") {
    return notificationChoice();
  }
  try {
    if (window.localStorage.getItem(ASKED_KEY)) return notificationChoice();
    window.localStorage.setItem(ASKED_KEY, "true");
  } catch {
    // Storage blocked: this page still asks only once; a dismissed prompt may
    // come back next visit, which is the best the browser allows.
    if (askedThisPage) return notificationChoice();
    askedThisPage = true;
  }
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
