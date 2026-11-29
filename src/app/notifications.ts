/** PRD 9.3: the dashboard's notification notice, and the browser's answer. */
export type NotificationChoice = "granted" | "off";

/** Notifications only reach the user when the browser permission is granted. */
export function notificationChoice(): NotificationChoice {
  if (typeof Notification === "undefined") return "off";
  return Notification.permission === "granted" ? "granted" : "off";
}

/** Whether this browser has a Notifications API at all (the notice is optional). */
export function notificationsSupported(): boolean {
  return typeof Notification !== "undefined";
}

/**
 * Asks for the Notifications permission from a click. A denied or dismissed
 * prompt is "off": PRD 9.3 says the app stays fully usable without it, so the
 * answer never blocks anything.
 */
export async function askForNotifications(): Promise<NotificationChoice> {
  if (!notificationsSupported()) return "off";
  try {
    const answer = await Notification.requestPermission();
    return answer === "granted" ? "granted" : "off";
  } catch {
    return "off";
  }
}
