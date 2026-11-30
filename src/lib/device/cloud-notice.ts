/**
 * Whether this person has acknowledged the cloud reader's notice in this
 * browser (PRD 9.1). A device without Gemini Nano sends the redacted text of
 * the screen to the cloud; the notice says so plainly, and nobody reaches a
 * session there without having pressed its one button.
 *
 * It is kept per account and per browser: another account on a shared
 * computer is told too, and so is the same person on another computer
 * without Nano. If the browser can't keep site data, the notice simply shows
 * again on the next open, which errs on the side of telling.
 */
const PREFIX = "dakoro.cloud-notice:";

/** Bumped when what the notice says changes enough to need a fresh "I understand". */
export const CLOUD_NOTICE_VERSION = "1";

/** Acknowledged in this page even where storage is blocked. */
const acknowledgedHere = new Set<string>();

export function isCloudNoticeAcknowledged(uid: string | null): boolean {
  if (!uid) return false;
  if (acknowledgedHere.has(uid)) return true;
  try {
    return globalThis.localStorage?.getItem(PREFIX + uid) === CLOUD_NOTICE_VERSION;
  } catch {
    return false;
  }
}

export function acknowledgeCloudNotice(uid: string): void {
  acknowledgedHere.add(uid);
  try {
    globalThis.localStorage?.setItem(PREFIX + uid, CLOUD_NOTICE_VERSION);
  } catch {
    // It holds for this page; the next open asks again.
  }
}
