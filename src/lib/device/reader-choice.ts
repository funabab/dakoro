/**
 * Whether the person chose the cloud reader although the browser could run
 * Gemini Nano (PRD 9.1: every setup step can be skipped; owner, 2026-11-30).
 *
 * The choice is the account's setting `screenReader` ("cloud" after a Skip
 * on the Gemini Nano download), so it follows the person to every browser.
 * The device checks have no account, so the app gate tells this module what
 * the signed-in account says before it runs them. A Skip made in this page
 * is held here as well: it applies at once, and stays for that account in
 * this page even if the save to the account fails.
 */
let account = false;
let skippedHere = false;

export function isCloudReaderChosen(): boolean {
  return account || skippedHere;
}

/** What the signed-in account's setting says; false when nobody is signed in. */
export function setAccountReaderChoice(cloud: boolean): void {
  account = cloud;
}

/** Another account, or nobody, is signed in: this page's Skip was not theirs. */
export function forgetReaderChoiceHere(): void {
  skippedHere = false;
}

/** A Skip on the Gemini Nano download, in this page. */
export function chooseCloudReaderHere(): void {
  skippedHere = true;
}
