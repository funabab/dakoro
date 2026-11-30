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
  } catch {
    // The permission below is still the truth.
  }
  // No clear answer: what the browser now holds. Safari can answer "default"
  // at once (a request made without a click is still open) and grant a
  // moment later, which left the notice up until a reload; whoever shows the
  // notice also watches the permission (`watchNotificationChoice`).
  return notificationChoice();
}

/**
 * Calls back when the browser's permission changes while the page is open:
 * the prompt was answered late, or the user changed it in the browser's own
 * settings. The Permissions API reports it where it can; reading the
 * permission again on a timer and on return to the tab covers the browsers
 * where it can't (Safari), and costs one property read.
 */
export function watchNotificationChoice(
  onChange: (choice: NotificationChoice) => void,
  intervalMs = 1000,
): () => void {
  if (!notificationsSupported()) return () => undefined;
  let last = notificationChoice();
  const check = () => {
    const next = notificationChoice();
    if (next === last) return;
    last = next;
    onChange(next);
  };
  const timer = setInterval(check, intervalMs);
  window.addEventListener("focus", check);
  document.addEventListener("visibilitychange", check);
  return () => {
    clearInterval(timer);
    window.removeEventListener("focus", check);
    document.removeEventListener("visibilitychange", check);
  };
}
