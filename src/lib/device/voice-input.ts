/**
 * Whether voice input is off on this browser (PRD 9.1 step 4 and 9.8). It is
 * off when Chrome can't recognise speech on the device, and when the user
 * chooses "Skip voice input". The app reads this flag wherever it would show a
 * mic, so it never offers one that can't work. It is a browser fact, not an
 * account setting: the speech pack and the flag live on this computer.
 *
 * Storage is best effort: blocked site data means the flag can't be kept, but
 * the speech probe still answers, so a missing flag never claims voice input
 * works when it doesn't and never blocks the app.
 */
export const VOICE_INPUT_KEY = "dakoro.voice-input";

/** Voice input is off unless this browser was explicitly left with it on. */
export function isVoiceInputOff(): boolean {
  try {
    return globalThis.localStorage?.getItem(VOICE_INPUT_KEY) === "off";
  } catch {
    return false;
  }
}

export function setVoiceInputOff(off: boolean): void {
  try {
    if (off) globalThis.localStorage?.setItem(VOICE_INPUT_KEY, "off");
    else globalThis.localStorage?.removeItem(VOICE_INPUT_KEY);
  } catch {
    // Nothing to remember; the next check still reports the real state.
  }
}
