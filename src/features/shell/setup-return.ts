import { isSettingsSection, type SettingsSection } from "../settings/types";

/**
 * Where a setup step that Settings sent the person to should lead back to
 * (PRD 9.15): the Settings section they came from. While it is set, the step
 * is shown on its own, without the step tracker, and finishing or skipping
 * it returns there instead of going to the dashboard.
 *
 * It is kept for the tab, not just the page: setting Gemini Nano up reloads
 * the app before its step is shown.
 */
const KEY = "dakoro.setup-return";

let here: SettingsSection | null | undefined;

export function setupReturn(): SettingsSection | null {
  if (here !== undefined) return here;
  try {
    const stored = globalThis.sessionStorage?.getItem(KEY);
    return isSettingsSection(stored) ? stored : null;
  } catch {
    return null;
  }
}

export function setSetupReturn(section: SettingsSection | null): void {
  here = section;
  try {
    if (section) globalThis.sessionStorage?.setItem(KEY, section);
    else globalThis.sessionStorage?.removeItem(KEY);
  } catch {
    // It holds for this page.
  }
}
