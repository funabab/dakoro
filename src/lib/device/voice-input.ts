/**
 * Whether voice input can work in this browser (PRD 9.1 step 4 and 9.8). It
 * is off when Chrome can't recognise speech on the device, and until the
 * speech pack is installed. The app reads this flag wherever it would show a
 * mic, so it never offers one that can't work.
 *
 * This is a browser fact, not a preference: the speech pack lives on this
 * computer. The user's own choice (Skip on the speech step, or turning voice
 * input back on) is an account setting, `voiceInput`, and follows them to
 * their other devices (PRD 9.15). The mic appears only when both agree.
 *
 * Storage is best effort: blocked site data means the flag can't be kept, but
 * the speech probe still answers, so a missing flag never claims voice input
 * works when it doesn't and never blocks the app.
 */
export const VOICE_INPUT_KEY = "dakoro.voice-input";

/** The key an earlier build kept the user's Skip under; it is cleared on sight. */
const LEGACY_CHOICE_KEY = "dakoro.voice-input-choice";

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
  clear(LEGACY_CHOICE_KEY);
  if (off) store(VOICE_INPUT_KEY, "off");
  else clear(VOICE_INPUT_KEY);
}
