/**
 * Whether the person chose the cloud reader on a device that could run
 * Gemini Nano (PRD 9.1: every setup step can be skipped; owner, 2026-11-30).
 * A Skip on the Gemini Nano download sets it, after the cloud reader's notice
 * has been shown and accepted; "Set up Gemini Nano" in Settings clears it.
 *
 * It is kept per browser, not on the account: the model lives on this
 * computer, so the choice not to download it does too. Another account on
 * the same computer takes the same route, but still has to accept the notice
 * itself (`cloud-notice.ts` is per account). If the browser can't keep site
 * data the choice holds for this page, and the next open offers the download
 * again.
 */
const KEY = "dakoro.reader-choice";

let chosenHere: boolean | null = null;

export function isCloudReaderChosen(): boolean {
  if (chosenHere !== null) return chosenHere;
  try {
    return globalThis.localStorage?.getItem(KEY) === "cloud";
  } catch {
    return false;
  }
}

export function chooseCloudReader(chosen: boolean): void {
  chosenHere = chosen;
  try {
    if (chosen) globalThis.localStorage?.setItem(KEY, "cloud");
    else globalThis.localStorage?.removeItem(KEY);
  } catch {
    // It holds for this page.
  }
}
