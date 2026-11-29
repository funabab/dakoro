/**
 * Whether voice input is off on this browser (PRD 9.1 step 4 and 9.8). It is
 * off when Chrome can't recognise speech on the device, and when the user
 * chooses "Skip voice input". The app reads this flag wherever it would show a
 * mic, so it never offers one that can't work. It is a browser fact, not an
 * account setting: the speech pack and the flag live on this computer.
 *
 * Two facts are kept apart. The effective flag says what the mic may do right
 * now; the choice says whether the user themselves turned voice input off with
 * Skip. The device checks may update the flag from what Chrome reports, but
 * they never overwrite the choice, so a Skip keeps the step away on every app
 * open until the user turns voice input back on (Settings, later work).
 *
 * Storage is best effort: blocked site data means the flag can't be kept, but
 * the speech probe still answers, so a missing flag never claims voice input
 * works when it doesn't and never blocks the app.
 */
export const VOICE_INPUT_KEY = "dakoro.voice-input";

/** The user's own choice, separate from what the speech probe reports. */
export const VOICE_INPUT_CHOICE_KEY = "dakoro.voice-input-choice";

function read(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function store(key: string, value: string): void {
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch {
    // Nothing to remember; the next check still reports the real state.
  }
}

function clear(key: string): void {
  try {
    globalThis.localStorage?.removeItem(key);
  } catch {
    // Nothing to remember; the next check still reports the real state.
  }
}

/** Voice input is off unless this browser was explicitly left with it on. */
export function isVoiceInputOff(): boolean {
  return read(VOICE_INPUT_KEY) === "off";
}

export function setVoiceInputOff(off: boolean): void {
  if (off) store(VOICE_INPUT_KEY, "off");
  else clear(VOICE_INPUT_KEY);
}

/** True when the user chose Skip, not when the probe merely found no pack. */
export function isVoiceInputSkipped(): boolean {
  return read(VOICE_INPUT_CHOICE_KEY) === "off";
}

/** Records the user's Skip: voice input stays off until they turn it on. */
export function skipVoiceInput(): void {
  store(VOICE_INPUT_CHOICE_KEY, "off");
  setVoiceInputOff(true);
}

/**
 * Turns voice input back on and forgets an earlier Skip. Settings will call
 * this once it can install or re-check the pack; the onboarding step uses it
 * after a successful install too.
 */
export function turnVoiceInputOn(): void {
  clear(VOICE_INPUT_CHOICE_KEY);
  setVoiceInputOff(false);
}
